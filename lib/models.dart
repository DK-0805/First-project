class ChatComment {
  const ChatComment({
    required this.id,
    required this.authorUid,
    required this.authorName,
    required this.authorPhoto,
    required this.text,
    required this.createdAtMs,
    this.likes = const [],
  });

  final String id;
  final String authorUid;
  final String authorName;
  final String authorPhoto;
  final String text;
  final int createdAtMs;
  final List<String> likes;

  factory ChatComment.fromMap(Map<String, dynamic> data) {
    return ChatComment(
      id: data['id']?.toString() ?? '',
      authorUid: data['authorUid']?.toString() ?? '',
      authorName: data['authorName']?.toString() ?? 'Member',
      authorPhoto: data['authorPhoto']?.toString() ?? '',
      text: data['text']?.toString() ?? '',
      createdAtMs: _intValue(data['createdAtMs']),
      likes: _stringList(data['likes']),
    );
  }

  Map<String, Object?> toMap() => {
    'id': id,
    'authorUid': authorUid,
    'authorName': authorName,
    'authorPhoto': authorPhoto,
    'text': text,
    'createdAtMs': createdAtMs,
    if (likes.isNotEmpty) 'likes': likes,
  };
}

class ChatPost {
  const ChatPost({
    required this.id,
    required this.authorUid,
    required this.authorName,
    required this.authorPhoto,
    required this.content,
    required this.createdAtMs,
    this.communityId,
    this.editedAtMs,
    this.likes = const [],
    this.saves = const [],
    this.reposts = const [],
    this.archivedBy = const [],
    this.comments = const [],
    this.media = const [],
    this.poll,
    this.isExample = false,
    this.visibleTo = const [],
  });

  final String id;
  final String authorUid;
  final String authorName;
  final String authorPhoto;
  final String content;
  final int createdAtMs;
  final String? communityId;
  final int? editedAtMs;
  final List<String> likes;
  final List<String> saves;
  final List<String> reposts;
  final List<String> archivedBy;
  final List<ChatComment> comments;
  final List<ChatMedia> media;
  final ChatPoll? poll;
  final bool isExample;
  final List<String> visibleTo;

  bool get isSeededExample =>
      isExample || authorUid.startsWith('seed-') || id.startsWith('seed-');

  factory ChatPost.fromMap(
    String id,
    Map<String, dynamic> data, {
    String? communityId,
  }) {
    final rawComments = data['comments'];
    return ChatPost(
      id: data['id']?.toString() ?? id,
      authorUid: data['authorUid']?.toString() ?? '',
      authorName: data['authorName']?.toString() ?? 'Member',
      authorPhoto: data['authorPhoto']?.toString() ?? '',
      content: data['content']?.toString() ?? '',
      createdAtMs: _intValue(data['createdAtMs']),
      communityId: communityId,
      editedAtMs: data['editedAtMs'] == null
          ? null
          : _intValue(data['editedAtMs']),
      likes: _stringList(data['likes']),
      saves: _stringList(data['saves']),
      reposts: _stringList(data['reposts']),
      archivedBy: _stringList(data['archivedBy']),
      comments: rawComments is Iterable
          ? rawComments
                .whereType<Map>()
                .map(
                  (comment) =>
                      ChatComment.fromMap(Map<String, dynamic>.from(comment)),
                )
                .toList()
          : const [],
      media: data['media'] is Iterable
          ? (data['media'] as Iterable)
                .whereType<Map>()
                .map(
                  (item) => ChatMedia.fromMap(Map<String, dynamic>.from(item)),
                )
                .toList()
          : const [],
      poll: data['poll'] is Map
          ? ChatPoll.fromMap(Map<String, dynamic>.from(data['poll'] as Map))
          : null,
      isExample: data['isExample'] == true,
      visibleTo: _stringList(data['visibleTo']),
    );
  }

  Map<String, Object?> toMap() => {
    'id': id,
    'authorUid': authorUid,
    'authorName': authorName,
    'authorPhoto': authorPhoto,
    'content': content,
    'createdAtMs': createdAtMs,
    'likes': likes,
    'saves': saves,
    'reposts': reposts,
    if (archivedBy.isNotEmpty) 'archivedBy': archivedBy,
    'comments': comments.map((comment) => comment.toMap()).toList(),
    if (media.isNotEmpty) 'media': media.map((item) => item.toMap()).toList(),
    if (poll != null) 'poll': poll!.toMap(),
    if (isExample) 'isExample': true,
    if (visibleTo.isNotEmpty) 'visibleTo': visibleTo,
    if (editedAtMs != null) 'editedAtMs': editedAtMs,
  };
}

class ChatPostPage {
  const ChatPostPage({
    required this.posts,
    required this.hasMore,
    this.cursors = const {},
  });

  final List<ChatPost> posts;
  final bool hasMore;
  final Map<String, Object?> cursors;
}

class ChatStory {
  const ChatStory({
    required this.id,
    required this.authorUid,
    required this.authorName,
    required this.authorPhoto,
    required this.text,
    required this.createdAtMs,
    required this.expiresAtMs,
    this.seenBy = const [],
  });

  final String id;
  final String authorUid;
  final String authorName;
  final String authorPhoto;
  final String text;
  final int createdAtMs;
  final int expiresAtMs;
  final List<String> seenBy;

  bool isActiveAt(int timestampMs) => expiresAtMs > timestampMs;

  factory ChatStory.fromMap(String id, Map<String, dynamic> data) {
    return ChatStory(
      id: data['id']?.toString() ?? id,
      authorUid: data['authorUid']?.toString() ?? '',
      authorName: data['authorName']?.toString() ?? 'Member',
      authorPhoto: data['authorPhoto']?.toString() ?? '',
      text: data['text']?.toString() ?? '',
      createdAtMs: _intValue(data['createdAtMs']),
      expiresAtMs: _intValue(data['expiresAtMs']),
      seenBy: _stringList(data['seenBy']),
    );
  }
}

class ChatMedia {
  const ChatMedia({
    required this.url,
    required this.type,
    this.storagePath = '',
    this.fileName = '',
    this.contentType = '',
  });

  final String url;
  final String type;
  final String storagePath;
  final String fileName;
  final String contentType;

  factory ChatMedia.fromMap(Map<String, dynamic> data) {
    return ChatMedia(
      url: data['url']?.toString() ?? '',
      type: data['type']?.toString() ?? 'image',
      storagePath: data['storagePath']?.toString() ?? '',
      fileName: data['fileName']?.toString() ?? '',
      contentType: data['contentType']?.toString() ?? '',
    );
  }

  Map<String, Object?> toMap() => {
    'url': url,
    'type': type,
    if (storagePath.isNotEmpty) 'storagePath': storagePath,
    if (fileName.isNotEmpty) 'fileName': fileName,
    if (contentType.isNotEmpty) 'contentType': contentType,
  };
}

class ChatPollOption {
  const ChatPollOption({
    required this.id,
    required this.text,
    this.voters = const [],
  });

  final String id;
  final String text;
  final List<String> voters;

  factory ChatPollOption.fromMap(Map<String, dynamic> data) {
    return ChatPollOption(
      id: data['id']?.toString() ?? '',
      text: data['text']?.toString() ?? '',
      voters: _stringList(data['voters']),
    );
  }

  Map<String, Object?> toMap() => {'id': id, 'text': text, 'voters': voters};
}

class ChatPoll {
  const ChatPoll({
    required this.question,
    required this.options,
    this.endsAtMs,
  });

  final String question;
  final List<ChatPollOption> options;
  final int? endsAtMs;

  int get totalVotes =>
      options.fold(0, (total, option) => total + option.voters.length);

  factory ChatPoll.fromMap(Map<String, dynamic> data) {
    final rawOptions = data['options'];
    return ChatPoll(
      question: data['question']?.toString() ?? '',
      options: rawOptions is Iterable
          ? rawOptions
                .whereType<Map>()
                .map(
                  (option) =>
                      ChatPollOption.fromMap(Map<String, dynamic>.from(option)),
                )
                .toList()
          : const [],
      endsAtMs: data['endsAtMs'] == null ? null : _intValue(data['endsAtMs']),
    );
  }

  Map<String, Object?> toMap() => {
    'question': question,
    'options': options.map((option) => option.toMap()).toList(),
    if (endsAtMs != null) 'endsAtMs': endsAtMs,
  };
}

class ChatCommunity {
  const ChatCommunity({
    required this.id,
    required this.name,
    required this.description,
    required this.ownerUid,
    required this.members,
    required this.createdAtMs,
    this.adminUids = const [],
    this.isPrivate = false,
  });

  final String id;
  final String name;
  final String description;
  final String ownerUid;
  final List<String> members;
  final int createdAtMs;
  final List<String> adminUids;
  final bool isPrivate;

  List<String> get admins =>
      adminUids.isEmpty && ownerUid.isNotEmpty ? [ownerUid] : adminUids;

  bool isAdmin(String uid) =>
      members.contains(uid) && (uid == ownerUid || admins.contains(uid));

  factory ChatCommunity.fromMap(String id, Map<String, dynamic> data) {
    return ChatCommunity(
      id: id,
      name: data['name']?.toString() ?? 'Community',
      description: data['description']?.toString() ?? '',
      ownerUid: data['ownerUid']?.toString() ?? '',
      members: _stringList(data['members']),
      createdAtMs: _intValue(data['createdAtMs']),
      adminUids: _stringList(data['adminUids']),
      isPrivate: data['isPrivate'] == true,
    );
  }
}

class ChatProfile {
  const ChatProfile({
    required this.uid,
    required this.displayName,
    required this.photoURL,
    this.followers = const [],
    this.following = const [],
    this.username = '',
    this.bio = '',
    this.website = '',
    this.location = '',
    this.coverPhotoURL = '',
    this.isPrivate = false,
    this.profileStatus = '',
    this.notificationPreferences = const {},
    this.blockedUids = const [],
    this.mutedUids = const [],
    this.restrictedUids = const [],
    this.mutedCommunityIds = const [],
    this.createdAtMs = 0,
  });

  final String uid;
  final String displayName;
  final String photoURL;
  final List<String> followers;
  final List<String> following;
  final String username;
  final String bio;
  final String website;
  final String location;
  final String coverPhotoURL;
  final bool isPrivate;
  final String profileStatus;
  final Map<String, bool> notificationPreferences;
  final List<String> blockedUids;
  final List<String> mutedUids;
  final List<String> restrictedUids;
  final List<String> mutedCommunityIds;
  final int createdAtMs;

  factory ChatProfile.fromMap(String uid, Map<String, dynamic> data) {
    return ChatProfile(
      uid: uid,
      displayName: data['displayName']?.toString() ?? '',
      photoURL: data['photoURL']?.toString() ?? '',
      followers: _stringList(data['followers']),
      following: _stringList(data['following']),
      username: data['username']?.toString() ?? '',
      bio: data['bio']?.toString() ?? '',
      website: data['website']?.toString() ?? '',
      location: data['location']?.toString() ?? '',
      coverPhotoURL: data['coverPhotoURL']?.toString() ?? '',
      isPrivate: data['isPrivate'] == true,
      profileStatus: data['profileStatus']?.toString() ?? '',
      notificationPreferences: data['notificationPreferences'] is Map
          ? (data['notificationPreferences'] as Map).map(
              (key, value) => MapEntry(key.toString(), value == true),
            )
          : const {},
      blockedUids: _stringList(data['blockedUids']),
      mutedUids: _stringList(data['mutedUids']),
      restrictedUids: _stringList(data['restrictedUids']),
      mutedCommunityIds: _stringList(data['mutedCommunityIds']),
      createdAtMs: _intValue(data['createdAtMs']),
    );
  }
}

class ChatConversation {
  const ChatConversation({
    required this.id,
    required this.participants,
    required this.participantNames,
    required this.participantPhotos,
    required this.createdAtMs,
    required this.updatedAtMs,
    required this.lastMessageText,
    required this.lastMessageAtMs,
    required this.lastSenderUid,
    required this.unreadCounts,
    required this.lastReadAtMs,
  });

  final String id;
  final List<String> participants;
  final Map<String, String> participantNames;
  final Map<String, String> participantPhotos;
  final int createdAtMs;
  final int updatedAtMs;
  final String lastMessageText;
  final int lastMessageAtMs;
  final String lastSenderUid;
  final Map<String, int> unreadCounts;
  final Map<String, int> lastReadAtMs;

  String otherUid(String uid) =>
      participants.firstWhere((participant) => participant != uid);

  int unreadCount(String uid) => unreadCounts[uid] ?? 0;

  factory ChatConversation.fromMap(String id, Map<String, dynamic> data) {
    return ChatConversation(
      id: id,
      participants: _stringList(data['participants']),
      participantNames: _stringMap(data['participantNames']),
      participantPhotos: _stringMap(data['participantPhotos']),
      createdAtMs: _intValue(data['createdAtMs']),
      updatedAtMs: _intValue(data['updatedAtMs']),
      lastMessageText: data['lastMessageText']?.toString() ?? '',
      lastMessageAtMs: _intValue(data['lastMessageAtMs']),
      lastSenderUid: data['lastSenderUid']?.toString() ?? '',
      unreadCounts: _intMap(data['unreadCounts']),
      lastReadAtMs: _intMap(data['lastReadAtMs']),
    );
  }
}

class ChatMessage {
  const ChatMessage({
    required this.id,
    required this.senderUid,
    required this.senderName,
    required this.senderPhoto,
    required this.text,
    required this.createdAtMs,
  });

  final String id;
  final String senderUid;
  final String senderName;
  final String senderPhoto;
  final String text;
  final int createdAtMs;

  factory ChatMessage.fromMap(String id, Map<String, dynamic> data) {
    return ChatMessage(
      id: id,
      senderUid: data['senderUid']?.toString() ?? '',
      senderName: data['senderName']?.toString() ?? 'Member',
      senderPhoto: data['senderPhoto']?.toString() ?? '',
      text: data['text']?.toString() ?? '',
      createdAtMs: _intValue(data['createdAtMs']),
    );
  }
}

class ChatFollowRequest {
  const ChatFollowRequest({
    required this.uid,
    required this.displayName,
    required this.photoURL,
    required this.createdAtMs,
    required this.read,
  });

  final String uid;
  final String displayName;
  final String photoURL;
  final int createdAtMs;
  final bool read;

  factory ChatFollowRequest.fromMap(String uid, Map<String, dynamic> data) =>
      ChatFollowRequest(
        uid: uid,
        displayName: data['displayName']?.toString() ?? 'Member',
        photoURL: data['photoURL']?.toString() ?? '',
        createdAtMs: _intValue(data['createdAtMs']),
        read: data['read'] == true,
      );
}

List<String> _stringList(Object? value) {
  if (value is! Iterable) return const [];
  return value.whereType<String>().toList();
}

int _intValue(Object? value) {
  if (value is num) return value.toInt();
  return int.tryParse(value?.toString() ?? '') ?? 0;
}

Map<String, String> _stringMap(Object? value) {
  if (value is! Map) return const {};
  return value.map(
    (key, entry) => MapEntry(key.toString(), entry?.toString() ?? ''),
  );
}

Map<String, int> _intMap(Object? value) {
  if (value is! Map) return const {};
  return value.map((key, entry) => MapEntry(key.toString(), _intValue(entry)));
}
