import 'dart:convert';
import 'dart:developer' as developer;

import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:firebase_storage/firebase_storage.dart';
import 'package:rxdart/rxdart.dart';

import 'dart:typed_data';

import 'models.dart';

class FollowResult {
  const FollowResult({this.notificationError});

  final String? notificationError;
}

class ChatLedgerRepository {
  ChatLedgerRepository(this.firestore);

  final FirebaseFirestore firestore;

  CollectionReference<Map<String, dynamic>> _posts(String? communityId) {
    if (communityId == null) return firestore.collection('posts');
    return firestore
        .collection('communities')
        .doc(communityId)
        .collection('posts');
  }

  DocumentReference<Map<String, dynamic>> _postReference(
    String? communityId,
    String postId,
  ) => _posts(communityId).doc(postId);

  Stream<List<ChatPost>> watchPosts({String? communityId, int? limit}) {
    Query<Map<String, dynamic>> publicQuery = _posts(communityId)
        .orderBy('createdAtMs', descending: true);
    if (limit != null) publicQuery = publicQuery.limit(limit);
    final publicPosts = publicQuery.snapshots().map(
      (snapshot) => snapshot.docs
          .map(
            (doc) =>
                ChatPost.fromMap(doc.id, doc.data(), communityId: communityId),
          )
          .where((post) => !post.isSeededExample)
          .toList(),
    );
    return publicPosts;
  }

  Stream<List<ChatStory>> watchStories() {
    final now = DateTime.now().millisecondsSinceEpoch;
    final publicStories = firestore
        .collection('stories')
        .where('expiresAtMs', isGreaterThan: now)
        .orderBy('expiresAtMs')
        .snapshots()
        .map(
          (snapshot) => snapshot.docs
              .map((doc) => ChatStory.fromMap(doc.id, doc.data()))
              .toList(),
        );
    return publicStories;
  }

  Future<void> createStory({
    required String authorUid,
    required String authorName,
    required String authorPhoto,
    required String text,
  }) async {
    final collection = firestore.collection('stories');
    final generatedId = collection.doc().id;
    final reference = collection.doc(generatedId);
    final createdAtMs = DateTime.now().millisecondsSinceEpoch;
    await reference.set({
      'id': reference.id,
      'authorUid': authorUid,
      'authorName': authorName,
      'authorPhoto': authorPhoto,
      'text': text,
      'createdAtMs': createdAtMs,
      'expiresAtMs': createdAtMs + const Duration(hours: 24).inMilliseconds,
      'seenBy': <String>[],
    });
  }

  Future<void> markStorySeen({
    required String storyId,
    required String uid,
  }) async {
    final storyRef = firestore.collection('stories').doc(storyId);
    await firestore.runTransaction((transaction) async {
      final snapshot = await transaction.get(storyRef);
      if (!snapshot.exists ||
          _stringValues(snapshot.data()?['seenBy']).contains(uid)) {
        return;
      }
      transaction.update(storyRef, {
        'seenBy': FieldValue.arrayUnion([uid]),
      });
    });
  }

  Stream<ChatPostPage> watchFeedPage(String uid, {required int limit}) {
    return watchCommunities().switchMap((communities) {
      final joined = communities.where(
        (community) => community.members.contains(uid),
      );
      final streams = <Stream<_PostSourcePage>>[
        _watchPostPage(communityId: null, limit: limit),
        for (final community in joined) ...[
          _watchPostPage(communityId: community.id, limit: limit),
        ],
      ];
      return Rx.combineLatestList<_PostSourcePage>(streams).map((pages) {
        return ChatPostPage(
          posts: _uniquePosts([for (final page in pages) page.posts]),
          hasMore: pages.any((page) => page.hasMore),
          cursors: {
            for (final page in pages)
              if (page.cursor != null) page.key: page.cursor,
          },
        );
      });
    });
  }

  Stream<_PostSourcePage> _watchPostPage({
    required String? communityId,
    required int limit,
  }) {
    final path = communityId == null
        ? 'posts'
        : 'communities/$communityId/posts';
    final key = path;
    final query = _posts(communityId)
        .orderBy('createdAtMs', descending: true)
        .limit(limit + 1);
    return query
        .snapshots()
        .map((snapshot) {
          final consumed = snapshot.docs.take(limit).toList();
          final posts = consumed
              .map(
                (doc) => ChatPost.fromMap(
                  doc.id,
                  doc.data(),
                  communityId: communityId,
                ),
              )
              .where((post) => !post.isSeededExample)
              .toList();
          return _PostSourcePage(
            key: key,
            posts: posts,
            cursor: consumed.isEmpty ? null : consumed.last,
            hasMore: snapshot.docs.length > limit,
          );
        })
        .handleError((Object error, StackTrace stackTrace) {
          developer.log('Feed query $key failed: $error');
          Error.throwWithStackTrace(error, stackTrace);
        });
  }

  Future<ChatPostPage> loadMoreFeedPage(
    String uid, {
    required int limit,
    required Map<String, Object?> cursors,
  }) async {
    final communities = await watchCommunities().first;
    final sources = <String, String?>{
      'posts': null,
      for (final community in communities.where(
        (community) => community.members.contains(uid),
      )) ...{'communities/${community.id}/posts': community.id},
    };
    final nextCursors = Map<String, Object?>.from(cursors);
    final pages = await Future.wait(
      sources.entries.map((entry) async {
        final previousCursor = cursors[entry.key];
        if (previousCursor == null) {
          return _PostSourcePage(
            key: entry.key,
            posts: const [],
            cursor: null,
            hasMore: false,
          );
        }
        final communityId = entry.value;
        Query<Map<String, dynamic>> query = _posts(communityId)
            .orderBy('createdAtMs', descending: true);
        query = query
            .startAfterDocument(
              previousCursor as QueryDocumentSnapshot<Map<String, dynamic>>,
            )
            .limit(limit + 1);
        final snapshot = await query.get();
        final consumed = snapshot.docs.take(limit).toList();
        final posts = consumed
            .map(
              (doc) => ChatPost.fromMap(
                doc.id,
                doc.data(),
                communityId: communityId,
              ),
            )
            .where((post) => !post.isSeededExample)
            .toList();
        final cursor = consumed.isEmpty ? previousCursor : consumed.last;
        nextCursors[entry.key] = cursor;
        return _PostSourcePage(
          key: entry.key,
          posts: posts,
          cursor: cursor,
          hasMore: snapshot.docs.length > limit,
        );
      }),
    );
    return ChatPostPage(
      posts: _uniquePosts([for (final page in pages) page.posts]),
      hasMore: pages.any((page) => page.hasMore),
      cursors: nextCursors,
    );
  }

  Stream<List<ChatPost>> watchAllPosts(String uid) {
    return _watchPostCollections(uid).map(
      (collections) => _uniquePosts(collections)
          .where(
            (post) => post.visibleTo.isEmpty || post.visibleTo.contains(uid),
          )
          .toList(),
    );
  }

  Stream<List<List<ChatPost>>> _watchPostCollections(String uid) {
    return watchCommunities().switchMap((communities) {
      final joined = communities.where(
        (community) => community.members.contains(uid),
      );
      final streams = <Stream<List<ChatPost>>>[
        watchPosts(),
        for (final community in joined) watchPosts(communityId: community.id),
      ];
      return Rx.combineLatestList<List<ChatPost>>(streams);
    });
  }

  List<ChatPost> _uniquePosts(List<List<ChatPost>> collections) {
    final postsByPath = <String, ChatPost>{};
    for (final collection in collections) {
      for (final post in collection) {
        final path = '${post.communityId ?? 'posts'}/${post.id}';
        postsByPath[path] = post;
      }
    }
    return postsByPath.values.toList()..sort(_comparePosts);
  }

  int _comparePosts(ChatPost left, ChatPost right) {
    final timestampOrder = right.createdAtMs.compareTo(left.createdAtMs);
    return timestampOrder == 0 ? right.id.compareTo(left.id) : timestampOrder;
  }

  Stream<List<ChatCommunity>> watchCommunities() {
    return firestore
        .collection('communities')
        .snapshots()
        .handleError((Object error, StackTrace stackTrace) {
          developer.log('Community feed query failed: $error');
          Error.throwWithStackTrace(error, stackTrace);
        })
        .map(
          (snapshot) =>
              snapshot.docs
                  .map((doc) => ChatCommunity.fromMap(doc.id, doc.data()))
                  .toList()
                ..sort(
                  (a, b) =>
                      a.name.toLowerCase().compareTo(b.name.toLowerCase()),
                ),
        );
  }

  Stream<List<ChatProfile>> watchProfiles() {
    return firestore
        .collection('users')
        .snapshots()
        .map(
          (snapshot) =>
              snapshot.docs
                  .map((doc) => ChatProfile.fromMap(doc.id, doc.data()))
                  .toList()
                ..sort(
                  (a, b) => a.displayName.toLowerCase().compareTo(
                    b.displayName.toLowerCase(),
                  ),
                ),
        );
  }

  Stream<ChatProfile> watchProfile(String uid) {
    return firestore
        .collection('users')
        .doc(uid)
        .snapshots()
        .map(
          (snapshot) => ChatProfile.fromMap(
            uid,
            snapshot.data() ?? const <String, dynamic>{},
          ),
        );
  }

  Stream<List<ChatConversation>> watchConversations(String uid) {
    return firestore
        .collection('conversations')
        .where('participants', arrayContains: uid)
        .snapshots()
        .map(
          (snapshot) =>
              snapshot.docs
                  .map((doc) => ChatConversation.fromMap(doc.id, doc.data()))
                  .toList()
                ..sort((a, b) => b.updatedAtMs.compareTo(a.updatedAtMs)),
        );
  }

  Stream<List<ChatMessage>> watchMessages(String conversationId) {
    return firestore
        .collection('conversations')
        .doc(conversationId)
        .collection('messages')
        .orderBy('createdAtMs')
        .snapshots()
        .map(
          (snapshot) => snapshot.docs
              .map((doc) => ChatMessage.fromMap(doc.id, doc.data()))
              .toList(),
        );
  }

  Future<String> createOrGetConversation({
    required ChatProfile currentUser,
    required ChatProfile otherUser,
  }) async {
    if (currentUser.uid == otherUser.uid) {
      throw ArgumentError('A conversation requires two different users.');
    }
    final participants = [currentUser.uid, otherUser.uid]..sort();
    final conversationId = '${participants[0]}__${participants[1]}';
    final reference = firestore.collection('conversations').doc(conversationId);
    final now = DateTime.now().millisecondsSinceEpoch;
    final initialData = {
      'participants': participants,
      'participantNames': {
        currentUser.uid: currentUser.displayName,
        otherUser.uid: otherUser.displayName,
      },
      'participantPhotos': {
        currentUser.uid: currentUser.photoURL,
        otherUser.uid: otherUser.photoURL,
      },
      'createdAtMs': now,
      'updatedAtMs': now,
      'lastMessageText': '',
      'lastMessageId': '',
      'lastMessageAtMs': 0,
      'lastSenderUid': '',
      'unreadCounts': {currentUser.uid: 0, otherUser.uid: 0},
      'lastReadAtMs': {currentUser.uid: now, otherUser.uid: now},
    };
    try {
      await reference.set(initialData);
    } on FirebaseException catch (error) {
      if (error.code != 'permission-denied') rethrow;
      final existing = await reference.get();
      if (!existing.exists) rethrow;
      final existingParticipants = _participantUids(
        existing.data()?['participants'],
      );
      if (existingParticipants.length != 2 ||
          !existingParticipants.contains(currentUser.uid) ||
          !existingParticipants.contains(otherUser.uid)) {
        throw StateError('The conversation record is invalid.');
      }
    }
    return conversationId;
  }

  Future<void> sendMessage({
    required String conversationId,
    required String senderUid,
    required String senderName,
    required String senderPhoto,
    required String text,
  }) async {
    final messageText = text.trim();
    if (messageText.isEmpty || messageText.length > 2000) {
      throw ArgumentError('Messages must contain 1 to 2000 characters.');
    }
    final conversation = firestore
        .collection('conversations')
        .doc(conversationId);
    final message = conversation.collection('messages').doc();
    final now = DateTime.now().millisecondsSinceEpoch;

    await firestore.runTransaction((transaction) async {
      final snapshot = await transaction.get(conversation);
      final data = snapshot.data();
      final participants = _participantUids(data?['participants']);
      if (!snapshot.exists || !participants.contains(senderUid)) {
        throw StateError('Conversation is unavailable to this user.');
      }
      final recipient = participants.firstWhere(
        (participant) => participant != senderUid,
      );
      final unreadCounts = _unreadCounts(data?['unreadCounts'])
        ..[senderUid] = 0;
      unreadCounts[recipient] = (unreadCounts[recipient] ?? 0) + 1;
      transaction.set(message, {
        'senderUid': senderUid,
        'senderName': senderName,
        'senderPhoto': senderPhoto,
        'text': messageText,
        'createdAtMs': now,
      });
      transaction.update(conversation, {
        'lastMessageText': messageText,
        'lastMessageId': message.id,
        'lastMessageAtMs': now,
        'lastSenderUid': senderUid,
        'updatedAtMs': now,
        'unreadCounts': unreadCounts,
      });
    });
  }

  Future<void> markConversationRead({
    required String conversationId,
    required String uid,
  }) async {
    final conversation = firestore
        .collection('conversations')
        .doc(conversationId);
    await firestore.runTransaction((transaction) async {
      final snapshot = await transaction.get(conversation);
      final data = snapshot.data();
      if (!snapshot.exists ||
          !_participantUids(data?['participants']).contains(uid)) {
        return;
      }
      final unreadCounts = _unreadCounts(data?['unreadCounts']);
      if (unreadCounts[uid] == 0) return;
      unreadCounts[uid] = 0;
      final lastReadAtMs = _timestampMap(data?['lastReadAtMs']);
      lastReadAtMs[uid] = DateTime.now().millisecondsSinceEpoch;
      transaction.update(conversation, {
        'unreadCounts': unreadCounts,
        'lastReadAtMs': lastReadAtMs,
      });
    });
  }

  Stream<List<Map<String, dynamic>>> watchNotifications(String uid) {
    return firestore
        .collection('users')
        .doc(uid)
        .collection('notifications')
        .orderBy('createdAtMs', descending: true)
        .limit(100)
        .snapshots()
        .map(
          (snapshot) => snapshot.docs
              .map((doc) => {...doc.data(), 'id': doc.id})
              .toList(),
        );
  }

  Future<void> savePushToken({
    required String uid,
    required String token,
    required String platform,
  }) async {
    final tokenId = base64Url.encode(utf8.encode(token)).replaceAll('=', '');
    await firestore
        .collection('users')
        .doc(uid)
        .collection('pushTokens')
        .doc(tokenId)
        .set({
          'token': token,
          'platform': platform,
          'updatedAtMs': DateTime.now().millisecondsSinceEpoch,
        });
  }

  Future<void> removePushToken({required String uid, required String token}) {
    final tokenId = base64Url.encode(utf8.encode(token)).replaceAll('=', '');
    return firestore
        .collection('users')
        .doc(uid)
        .collection('pushTokens')
        .doc(tokenId)
        .delete();
  }

  Future<bool> hasPushToken({
    required String uid,
    required String token,
  }) async {
    final tokenId = base64Url.encode(utf8.encode(token)).replaceAll('=', '');
    final snapshot = await firestore
        .collection('users')
        .doc(uid)
        .collection('pushTokens')
        .doc(tokenId)
        .get();
    return snapshot.exists;
  }

  Stream<List<ChatFollowRequest>> watchFollowRequests(String uid) {
    return firestore
        .collection('users')
        .doc(uid)
        .collection('followRequests')
        .orderBy('createdAtMs')
        .snapshots()
        .map(
          (snapshot) => snapshot.docs
              .map((doc) => ChatFollowRequest.fromMap(doc.id, doc.data()))
              .toList(),
        );
  }

  Future<void> markFollowRequestsRead({
    required String uid,
    required List<String> requesterUids,
  }) async {
    final ids = requesterUids.toSet().toList();
    for (var offset = 0; offset < ids.length; offset += 450) {
      final batch = firestore.batch();
      for (final requesterUid in ids.skip(offset).take(450)) {
        batch.update(
          firestore
              .collection('users')
              .doc(uid)
              .collection('followRequests')
              .doc(requesterUid),
          {'read': true},
        );
      }
      await batch.commit();
    }
  }

  Future<void> markNotificationsRead({
    required String uid,
    required List<String> notificationIds,
  }) async {
    final ids = notificationIds.toSet().toList();
    for (var offset = 0; offset < ids.length; offset += 450) {
      final batch = firestore.batch();
      for (final notificationId in ids.skip(offset).take(450)) {
        batch.update(
          firestore
              .collection('users')
              .doc(uid)
              .collection('notifications')
              .doc(notificationId),
          {'read': true},
        );
      }
      await batch.commit();
    }
  }

  Stream<bool> watchFollowRequest({
    required String targetUid,
    required String requesterUid,
  }) {
    return firestore
        .collection('users')
        .doc(targetUid)
        .collection('followRequests')
        .doc(requesterUid)
        .snapshots()
        .map((snapshot) => snapshot.exists);
  }

  Future<void> setPrivateAccount({
    required String uid,
    required bool isPrivate,
  }) {
    return firestore.collection('users').doc(uid).set({
      'isPrivate': isPrivate,
    }, SetOptions(merge: true));
  }

  Future<void> setProfileStatus({required String uid, required String status}) {
    return firestore.collection('users').doc(uid).set({
      'profileStatus': status,
    }, SetOptions(merge: true));
  }

  Future<void> setProfileListMembership({
    required String uid,
    required String field,
    required String value,
    required bool active,
  }) {
    const supportedFields = {
      'blockedUids',
      'mutedUids',
      'restrictedUids',
      'mutedCommunityIds',
    };
    if (!supportedFields.contains(field)) {
      throw ArgumentError.value(field, 'field', 'Unsupported profile list');
    }
    return firestore.collection('users').doc(uid).set({
      field: active
          ? FieldValue.arrayUnion([value])
          : FieldValue.arrayRemove([value]),
    }, SetOptions(merge: true));
  }

  Future<void> setNotificationPreference({
    required String uid,
    required String type,
    required bool enabled,
  }) async {
    final reference = firestore.collection('users').doc(uid);
    final snapshot = await reference.get();
    final data = snapshot.data() ?? const <String, dynamic>{};
    final preferences = Map<String, dynamic>.from(
      data['notificationPreferences'] as Map? ?? const {},
    )..[type] = enabled;
    await reference.set({
      'notificationPreferences': preferences,
    }, SetOptions(merge: true));
  }

  Future<void> markNotificationRead({
    required String uid,
    required String notificationId,
  }) {
    return firestore
        .collection('users')
        .doc(uid)
        .collection('notifications')
        .doc(notificationId)
        .update({'read': true});
  }

  Future<void> _notify({
    required String recipientUid,
    required String actorUid,
    required String actorName,
    required String actorPhoto,
    required String type,
    required String text,
    String? postId,
  }) async {
    if (recipientUid.isEmpty || recipientUid == actorUid) return;
    final recipient = firestore.collection('users').doc(recipientUid);
    final profile = await recipient.get();
    final preferences = profile.data()?['notificationPreferences'];
    if (preferences is Map && preferences[type] == false) return;
    await recipient.collection('notifications').add({
      'actorUid': actorUid,
      'actorName': actorName,
      'actorPhoto': actorPhoto,
      'type': type,
      'text': text,
      'postId': ?postId,
      'createdAtMs': DateTime.now().millisecondsSinceEpoch,
      'read': false,
    });
  }

  Future<void> _notifyMentions({
    required String content,
    required String actorUid,
    required String actorName,
    required String actorPhoto,
    required String postId,
  }) async {
    final usernames = RegExp(r'@([A-Za-z0-9._]{3,24})')
        .allMatches(content)
        .map((match) => match.group(1)!.toLowerCase())
        .toSet();
    for (final username in usernames) {
      final mentionedUid = await findUidByUsername(username);
      if (mentionedUid != null) {
        await _notify(
          recipientUid: mentionedUid,
          actorUid: actorUid,
          actorName: actorName,
          actorPhoto: actorPhoto,
          type: 'mention',
          text: 'mentioned you in a thread',
          postId: postId,
        );
      }
    }
  }

  Future<void> saveProfile({
    required String uid,
    required String displayName,
    required String photoURL,
    String? username,
    String? bio,
    String? website,
    String? location,
    String? coverPhotoURL,
  }) {
    final data = <String, Object?>{
      'displayName': displayName,
      'photoURL': photoURL,
    };
    if (username != null) data['username'] = username;
    if (bio != null) data['bio'] = bio;
    if (website != null) data['website'] = website;
    if (location != null) data['location'] = location;
    if (coverPhotoURL != null) data['coverPhotoURL'] = coverPhotoURL;
    return firestore
        .collection('users')
        .doc(uid)
        .set(data, SetOptions(merge: true));
  }

  Future<bool> isUsernameAvailable({
    required String username,
    required String uid,
  }) async {
    final matches = await firestore
        .collection('users')
        .where('username', isEqualTo: username)
        .limit(1)
        .get();
    return matches.docs.every((document) => document.id == uid);
  }

  Future<String?> findUidByUsername(String username) async {
    final matches = await firestore
        .collection('users')
        .where('username', isEqualTo: username.toLowerCase())
        .limit(1)
        .get();
    return matches.docs.isEmpty ? null : matches.docs.first.id;
  }

  Future<ChatMedia> uploadMedia({
    required String uid,
    required String ownerId,
    required String fileName,
    required String contentType,
    required String type,
    required Uint8List bytes,
  }) async {
    final safeName = fileName.replaceAll(RegExp(r'[^A-Za-z0-9._-]'), '_');
    final path =
        'social-media/$uid/$ownerId/${DateTime.now().microsecondsSinceEpoch}-$safeName';
    final reference = FirebaseStorage.instance.ref(path);
    await reference.putData(bytes, SettableMetadata(contentType: contentType));
    return ChatMedia(
      url: await reference.getDownloadURL(),
      type: type,
      storagePath: path,
      fileName: fileName,
      contentType: contentType,
    );
  }

  Future<void> createPost({
    required String? communityId,
    required String authorUid,
    required String authorName,
    required String authorPhoto,
    required String content,
    String? postId,
    List<ChatMedia> media = const [],
    ChatPoll? poll,
  }) async {
    final collection = _posts(communityId);
    final generatedId = collection.doc().id;
    final rawPostId = postId ?? generatedId;
    final reference = collection.doc(rawPostId);
    final createdAtMs = DateTime.now().millisecondsSinceEpoch;
    final post = {
      'id': reference.id,
      'authorUid': authorUid,
      'authorName': authorName,
      'authorPhoto': authorPhoto,
      'content': content,
      'createdAtMs': createdAtMs,
      'likes': <String>[],
      'saves': <String>[],
      'reposts': <String>[],
      'comments': <Map<String, Object?>>[],
      if (media.isNotEmpty) 'media': media.map((item) => item.toMap()).toList(),
      if (poll != null) 'poll': poll.toMap(),
    };
    await firestore.runTransaction((transaction) async {
      final existing = await transaction.get(reference);
      if (existing.exists) {
        throw StateError('A post with this ID already exists.');
      }
      transaction.set(reference, post);
    });
    await _notifyMentions(
      content: content,
      actorUid: authorUid,
      actorName: authorName,
      actorPhoto: authorPhoto,
      postId: reference.id,
    );
  }

  Future<void> togglePostReaction({
    required String? communityId,
    required String postId,
    required String field,
    required String uid,
    required bool active,
  }) async {
    if (field != 'likes' && field != 'saves') {
      throw ArgumentError.value(field, 'field', 'Unsupported post reaction');
    }
    await _postReference(communityId, postId).update({
      field: active
          ? FieldValue.arrayUnion([uid])
          : FieldValue.arrayRemove([uid]),
    });
    if (active && field == 'likes') {
      await _notifyPostAuthor(
        communityId: communityId,
        postId: postId,
        actorUid: uid,
        type: 'like',
        text: 'liked your thread',
      );
    }
  }

  Future<void> toggleRepost({
    required String? communityId,
    required String postId,
    required String uid,
    required bool active,
  }) async {
    await _postReference(communityId, postId).update({
      'reposts': active
          ? FieldValue.arrayUnion([uid])
          : FieldValue.arrayRemove([uid]),
    });
    if (active) {
      await _notifyPostAuthor(
        communityId: communityId,
        postId: postId,
        actorUid: uid,
        type: 'repost',
        text: 'reposted your thread',
      );
    }
  }

  Future<void> toggleArchive({
    required String? communityId,
    required String postId,
    required String uid,
    required bool active,
  }) {
    return _postReference(communityId, postId).update({
      'archivedBy': active
          ? FieldValue.arrayUnion([uid])
          : FieldValue.arrayRemove([uid]),
    });
  }

  Future<void> _notifyPostAuthor({
    required String? communityId,
    required String postId,
    required String actorUid,
    required String type,
    required String text,
  }) async {
    final post = await _postReference(communityId, postId).get();
    final data = post.data();
    if (data == null) return;
    final actor = await firestore.collection('users').doc(actorUid).get();
    final actorData = actor.data() ?? const <String, dynamic>{};
    await _notify(
      recipientUid: data['authorUid']?.toString() ?? '',
      actorUid: actorUid,
      actorName: actorData['displayName']?.toString() ?? 'Member',
      actorPhoto: actorData['photoURL']?.toString() ?? '',
      type: type,
      text: text,
      postId: postId,
    );
  }

  Future<void> togglePollVote({
    required String? communityId,
    required String postId,
    required String optionId,
    required String uid,
  }) async {
    final reference = _postReference(communityId, postId);
    await firestore.runTransaction((transaction) async {
      final snapshot = await transaction.get(reference);
      if (!snapshot.exists) throw StateError('The post no longer exists.');
      final rawPoll = snapshot.data()?['poll'];
      if (rawPoll is! Map) throw StateError('The poll no longer exists.');
      final poll = Map<String, dynamic>.from(rawPoll);
      final rawOptions = poll['options'];
      final options = rawOptions is Iterable
          ? rawOptions
                .whereType<Map>()
                .map((option) => Map<String, dynamic>.from(option))
                .toList()
          : <Map<String, dynamic>>[];
      if (!options.any((option) => option['id'] == optionId)) {
        throw ArgumentError.value(optionId, 'optionId', 'Unknown poll option');
      }
      var alreadySelected = false;
      for (final option in options) {
        final voters = _mapStringList(option['voters']);
        if (option['id'] == optionId && voters.contains(uid)) {
          alreadySelected = true;
        }
        voters.remove(uid);
        if (option['id'] == optionId && !alreadySelected) voters.add(uid);
        option['voters'] = voters;
      }
      transaction.update(reference, {
        'poll': {...poll, 'options': options},
      });
    });
  }

  Future<void> addComment({
    required String? communityId,
    required String postId,
    required ChatComment comment,
  }) async {
    await _postReference(communityId, postId).update({
      'comments': FieldValue.arrayUnion([comment.toMap()]),
    });
    await _notifyPostAuthor(
      communityId: communityId,
      postId: postId,
      actorUid: comment.authorUid,
      type: 'reply',
      text: 'replied to your thread',
    );
    await _notifyMentions(
      content: comment.text,
      actorUid: comment.authorUid,
      actorName: comment.authorName,
      actorPhoto: comment.authorPhoto,
      postId: postId,
    );
  }

  List<String> _mapStringList(Object? value) {
    if (value is! Iterable) return <String>[];
    return value.whereType<String>().toList();
  }

  Future<void> toggleCommentLike({
    required String? communityId,
    required String postId,
    required String commentId,
    required String uid,
  }) async {
    final reference = _postReference(communityId, postId);
    var didLike = false;
    var commentAuthorUid = '';
    await firestore.runTransaction((transaction) async {
      final snapshot = await transaction.get(reference);
      if (!snapshot.exists) {
        throw StateError('The post no longer exists.');
      }
      final data = snapshot.data() ?? const <String, dynamic>{};
      final rawComments = data['comments'];
      final comments = rawComments is Iterable
          ? rawComments
                .whereType<Map>()
                .map((comment) => Map<String, dynamic>.from(comment))
                .toList()
          : <Map<String, dynamic>>[];
      final index = comments.indexWhere(
        (comment) => comment['id'] == commentId,
      );
      if (index < 0) throw StateError('The comment no longer exists.');
      final likes = (comments[index]['likes'] as List<dynamic>? ?? [])
          .whereType<String>()
          .toList();
      commentAuthorUid = comments[index]['authorUid']?.toString() ?? '';
      didLike = !likes.contains(uid);
      if (likes.contains(uid)) {
        likes.remove(uid);
      } else {
        likes.add(uid);
      }
      comments[index] = {...comments[index], 'likes': likes};
      transaction.update(reference, {'comments': comments});
    });
    if (didLike) {
      final actor = await firestore.collection('users').doc(uid).get();
      final actorData = actor.data() ?? const <String, dynamic>{};
      await _notify(
        recipientUid: commentAuthorUid,
        actorUid: uid,
        actorName: actorData['displayName']?.toString() ?? 'Member',
        actorPhoto: actorData['photoURL']?.toString() ?? '',
        type: 'like',
        text: 'liked your reply',
        postId: postId,
      );
    }
  }

  Future<void> updatePost({
    required String? communityId,
    required String postId,
    required String content,
  }) {
    return _postReference(communityId, postId).update({
      'content': content,
      'editedAtMs': DateTime.now().millisecondsSinceEpoch,
    });
  }

  Future<void> deletePost({
    required String? communityId,
    required String postId,
  }) {
    return _postReference(communityId, postId).delete();
  }

  Future<FollowResult> setFollow({
    required String me,
    required String other,
    required bool active,
    String actorName = 'Member',
    String actorPhoto = '',
  }) async {
    if (me == other) return const FollowResult();
    final meRef = firestore.collection('users').doc(me);
    final otherRef = firestore.collection('users').doc(other);
    final requestRef = otherRef.collection('followRequests').doc(me);
    if (active) {
      final otherSnapshot = await otherRef.get();
      if (otherSnapshot.data()?['isPrivate'] == true) {
        final existing = await requestRef.get();
        if (!existing.exists) {
          await requestRef.set({
            'displayName': actorName,
            'photoURL': actorPhoto,
            'createdAtMs': DateTime.now().millisecondsSinceEpoch,
            'read': false,
          });
          final notificationError = await _notifyFollow(
            recipientUid: other,
            actorUid: me,
            actorName: actorName,
            actorPhoto: actorPhoto,
            type: 'followRequest',
            text: 'requested to follow you',
          );
          return FollowResult(notificationError: notificationError);
        }
        return const FollowResult();
      }
    } else {
      final request = await requestRef.get();
      if (request.exists) {
        await requestRef.delete();
        return const FollowResult();
      }
    }
    final batch = firestore.batch();
    batch.set(meRef, {
      'following': active
          ? FieldValue.arrayUnion([other])
          : FieldValue.arrayRemove([other]),
    }, SetOptions(merge: true));
    batch.set(otherRef, {
      'followers': active
          ? FieldValue.arrayUnion([me])
          : FieldValue.arrayRemove([me]),
    }, SetOptions(merge: true));
    await batch.commit();
    if (active) {
      final notificationError = await _notifyFollow(
        recipientUid: other,
        actorUid: me,
        actorName: actorName,
        actorPhoto: actorPhoto,
        type: 'follow',
        text: 'started following you',
      );
      return FollowResult(notificationError: notificationError);
    }
    return const FollowResult();
  }

  Future<String?> _notifyFollow({
    required String recipientUid,
    required String actorUid,
    required String actorName,
    required String actorPhoto,
    required String type,
    required String text,
  }) async {
    try {
      await _notify(
        recipientUid: recipientUid,
        actorUid: actorUid,
        actorName: actorName,
        actorPhoto: actorPhoto,
        type: type,
        text: text,
      );
      return null;
    } on FirebaseException catch (error) {
      return error.code;
    }
  }

  Future<FollowResult> approveFollowRequest({
    required String targetUid,
    required String requesterUid,
    required String targetName,
    required String targetPhoto,
  }) async {
    final target = firestore.collection('users').doc(targetUid);
    final requester = firestore.collection('users').doc(requesterUid);
    final request = target.collection('followRequests').doc(requesterUid);
    await firestore.runTransaction((transaction) async {
      final requestSnapshot = await transaction.get(request);
      if (!requestSnapshot.exists) return;
      transaction.set(target, {
        'followers': FieldValue.arrayUnion([requesterUid]),
      }, SetOptions(merge: true));
      transaction.set(requester, {
        'following': FieldValue.arrayUnion([targetUid]),
      }, SetOptions(merge: true));
      transaction.delete(request);
    });
    final notificationError = await _notifyFollow(
      recipientUid: requesterUid,
      actorUid: targetUid,
      actorName: targetName,
      actorPhoto: targetPhoto,
      type: 'follow',
      text: 'accepted your follow request',
    );
    return FollowResult(notificationError: notificationError);
  }

  Future<void> rejectFollowRequest({
    required String targetUid,
    required String requesterUid,
  }) {
    return firestore
        .collection('users')
        .doc(targetUid)
        .collection('followRequests')
        .doc(requesterUid)
        .delete();
  }

  Future<void> createCommunity({
    required String id,
    required String name,
    required String description,
    required String ownerUid,
  }) {
    return firestore.collection('communities').doc(id).set({
      'name': name,
      'description': description,
      'ownerUid': ownerUid,
      'members': [ownerUid],
      'adminUids': [ownerUid],
      'isPrivate': false,
      'createdAtMs': DateTime.now().millisecondsSinceEpoch,
    });
  }

  Future<void> updateCommunityDetails({
    required String communityId,
    required String name,
    required String description,
  }) {
    return firestore.collection('communities').doc(communityId).update({
      'name': name.trim(),
      'description': description.trim(),
    });
  }

  Future<void> setCommunityPrivacy({
    required String communityId,
    required bool isPrivate,
  }) {
    return firestore.collection('communities').doc(communityId).update({
      'isPrivate': isPrivate,
    });
  }

  Future<void> setCommunityAdmin({
    required String communityId,
    required String memberUid,
    required bool isAdmin,
  }) async {
    if (memberUid.isEmpty) throw ArgumentError.value(memberUid, 'memberUid');
    final community = firestore.collection('communities').doc(communityId);
    await firestore.runTransaction((transaction) async {
      final snapshot = await transaction.get(community);
      if (!snapshot.exists) throw StateError('Community not found.');
      final data = snapshot.data()!;
      final ownerUid = data['ownerUid']?.toString() ?? '';
      final members = _stringValues(data['members']);
      if (!members.contains(memberUid)) {
        throw StateError('Only community members can be admins.');
      }
      if (memberUid == ownerUid && !isAdmin) {
        throw StateError('The community creator must remain an admin.');
      }
      final adminUids = _stringValues(data['adminUids']);
      if (ownerUid.isNotEmpty && !adminUids.contains(ownerUid)) {
        adminUids.add(ownerUid);
      }
      if (isAdmin && !adminUids.contains(memberUid)) {
        adminUids.add(memberUid);
      } else if (!isAdmin) {
        adminUids.remove(memberUid);
      }
      transaction.update(community, {'adminUids': adminUids});
    });
  }

  Future<void> removeCommunityMember({
    required String communityId,
    required String memberUid,
  }) async {
    final community = firestore.collection('communities').doc(communityId);
    await firestore.runTransaction((transaction) async {
      final snapshot = await transaction.get(community);
      if (!snapshot.exists) throw StateError('Community not found.');
      final data = snapshot.data()!;
      if (data['ownerUid'] == memberUid) {
        throw StateError('The community creator cannot be removed.');
      }
      final update = <String, Object?>{
        'members': FieldValue.arrayRemove([memberUid]),
      };
      if (_stringValues(data['adminUids']).contains(memberUid)) {
        update['adminUids'] = FieldValue.arrayRemove([memberUid]);
      }
      transaction.update(community, update);
    });
  }

  Future<void> setCommunityMembership({
    required String communityId,
    required String uid,
    required bool joined,
  }) async {
    final community = firestore.collection('communities').doc(communityId);
    await firestore.runTransaction((transaction) async {
      final snapshot = await transaction.get(community);
      if (!snapshot.exists) throw StateError('Community not found.');
      final data = snapshot.data()!;
      if (!joined && data['ownerUid'] == uid) {
        throw StateError('The community creator cannot leave.');
      }
      final update = <String, Object?>{
        'members': joined
            ? FieldValue.arrayUnion([uid])
            : FieldValue.arrayRemove([uid]),
      };
      if (!joined && _stringValues(data['adminUids']).contains(uid)) {
        update['adminUids'] = FieldValue.arrayRemove([uid]);
      }
      transaction.update(community, update);
    });
  }
}

class _PostSourcePage {
  const _PostSourcePage({
    required this.key,
    required this.posts,
    required this.cursor,
    required this.hasMore,
  });

  final String key;
  final List<ChatPost> posts;
  final Object? cursor;
  final bool hasMore;
}

List<String> _participantUids(Object? value) {
  if (value is! Iterable) return const [];
  return value.whereType<String>().toList();
}

Map<String, int> _unreadCounts(Object? value) {
  if (value is! Map) return const {};
  return value.map(
    (key, amount) => MapEntry(
      key.toString(),
      amount is num ? amount.toInt() : int.tryParse('$amount') ?? 0,
    ),
  );
}

List<String> _stringValues(Object? value) {
  if (value is! Iterable) return const [];
  return value.whereType<String>().toList();
}

Map<String, int> _timestampMap(Object? value) => _unreadCounts(value);
