import 'dart:async';

import 'package:firebase_auth/firebase_auth.dart';
import 'package:material_ui/material_ui.dart';

import 'chatledger_repository.dart';
import 'composer_sheet.dart';
import 'design_system.dart';
import 'models.dart';
import 'post_widgets.dart';
import 'push_notifications.dart';

class FeedScreen extends StatefulWidget {
  const FeedScreen({
    required this.user,
    required this.repository,
    required this.onOpenProfile,
    required this.onCreatePost,
    required this.recentlyPublishedPostKeys,
    super.key,
  });

  final User user;
  final ChatLedgerRepository repository;
  final OpenProfile onOpenProfile;
  final VoidCallback onCreatePost;
  final Set<String> recentlyPublishedPostKeys;

  @override
  State<FeedScreen> createState() => _FeedScreenState();
}

class _FeedScreenState extends State<FeedScreen> {
  bool _followingOnly = false;
  static const _pageSize = 20;
  Map<String, Object?> _cursors = {};
  final Map<String, ChatPost> _olderPosts = {};
  bool _hasMore = false;
  bool _cursorInitialized = false;
  bool _hasLoadedOlderPage = false;
  bool _loadingMore = false;

  @override
  void didUpdateWidget(covariant FeedScreen oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.user.uid != widget.user.uid) {
      _cursors = {};
      _olderPosts.clear();
      _hasMore = false;
      _cursorInitialized = false;
      _hasLoadedOlderPage = false;
      _loadingMore = false;
    }
  }

  Future<void> _loadOlderPosts() async {
    if (_loadingMore || !_hasMore) return;
    setState(() => _loadingMore = true);
    try {
      final page = await widget.repository.loadMoreFeedPage(
        widget.user.uid,
        limit: _pageSize,
        cursors: _cursors,
      );
      for (final post in page.posts) {
        _olderPosts['${post.communityId ?? 'posts'}/${post.id}'] = post;
      }
      _cursors = page.cursors;
      _hasMore = page.hasMore;
      _hasLoadedOlderPage = true;
    } catch (error) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Could not load older posts: $error')),
        );
      }
    } finally {
      if (mounted) setState(() => _loadingMore = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return StreamBuilder<ChatPostPage>(
      stream: widget.repository.watchFeedPage(
        widget.user.uid,
        limit: _pageSize,
      ),
      builder: (context, postsSnapshot) {
        if (postsSnapshot.hasError) {
          final error = postsSnapshot.error;
          debugPrint('Feed query failed: $error');
          return _ErrorState(
            title: 'The feed couldn’t load',
            message: error is FirebaseException
                ? 'Firestore ${error.code}: ${error.message ?? 'Request failed.'}'
                : 'Feed request failed: $error',
          );
        }
        if (!postsSnapshot.hasData) return const _LoadingState();
        return StreamBuilder<ChatProfile>(
          stream: widget.repository.watchProfile(widget.user.uid),
          builder: (context, profileSnapshot) {
            final page = postsSnapshot.data!;
            final ownProfile = profileSnapshot.data;
            if (!_cursorInitialized) {
              _cursors = page.cursors;
              _hasMore = page.hasMore;
              _cursorInitialized = true;
            } else if (!_hasLoadedOlderPage) {
              _hasMore = page.hasMore;
              _cursors = page.cursors;
            }
            final postsByPath = <String, ChatPost>{
              ..._olderPosts,
              for (final post in page.posts)
                '${post.communityId ?? 'posts'}/${post.id}': post,
            };
            final posts = postsByPath.values.toList()
              ..sort(
                (left, right) => right.createdAtMs.compareTo(left.createdAtMs),
              );
            final following =
                profileSnapshot.data?.following ?? const <String>[];
            final personalFeedPosts = posts
                .where(
                  (post) =>
                      (post.authorUid != widget.user.uid ||
                          widget.recentlyPublishedPostKeys.contains(
                            '${post.communityId ?? 'posts'}/${post.id}',
                          )) &&
                      !(ownProfile?.blockedUids.contains(post.authorUid) ??
                          false) &&
                      !(ownProfile?.mutedUids.contains(post.authorUid) ??
                          false) &&
                      !(ownProfile?.restrictedUids.contains(post.authorUid) ??
                          false) &&
                      (post.communityId == null ||
                          !(ownProfile?.mutedCommunityIds.contains(
                                post.communityId,
                              ) ??
                              false)),
                )
                .toList();
            final visiblePosts = _followingOnly
                ? personalFeedPosts
                      .where((post) => following.contains(post.authorUid))
                      .toList()
                : personalFeedPosts;
            visiblePosts.removeWhere(
              (post) => post.archivedBy.contains(post.authorUid),
            );
            return ListView(
              padding: const EdgeInsets.only(bottom: 100),
              children: [
                Padding(
                  padding: const EdgeInsets.fromLTRB(16, 8, 16, 4),
                  child: _StoriesRow(
                    user: widget.user,
                    repository: widget.repository,
                  ),
                ),
                Padding(
                  padding: const EdgeInsets.fromLTRB(16, 8, 16, 14),
                  child: _StartThreadPrompt(
                    user: widget.user,
                    onTap: widget.onCreatePost,
                  ),
                ),
                Padding(
                  padding: const EdgeInsets.fromLTRB(16, 4, 16, 12),
                  child: Row(
                    children: [
                      Text(
                        'Home',
                        style: theme.textTheme.titleLarge?.copyWith(
                          fontWeight: FontWeight.w800,
                          letterSpacing: -.4,
                        ),
                      ),
                      const Spacer(),
                      SegmentedButton<bool>(
                        segments: const [
                          ButtonSegment(value: false, label: Text('For you')),
                          ButtonSegment(value: true, label: Text('Following')),
                        ],
                        selected: {_followingOnly},
                        showSelectedIcon: false,
                        onSelectionChanged: (selection) =>
                            setState(() => _followingOnly = selection.first),
                      ),
                    ],
                  ),
                ),
                const Divider(),
                if (visiblePosts.isEmpty)
                  _EmptyState(
                    icon: Icons.forum_outlined,
                    title: _followingOnly
                        ? 'Your circle is quiet'
                        : posts.any((post) => post.authorUid == widget.user.uid)
                        ? 'Your posts are on your profile'
                        : 'Start here',
                    message: _followingOnly
                        ? 'Follow people to see their threads in this feed.'
                        : posts.any((post) => post.authorUid == widget.user.uid)
                        ? 'Your Home feed shows other members’ posts. Your posts remain on your profile.'
                        : 'Be the first to share something with your community.',
                  )
                else
                  ...visiblePosts.map(
                    (post) => Padding(
                      key: ValueKey(
                        '${post.communityId ?? 'posts'}/${post.id}',
                      ),
                      padding: const EdgeInsets.only(bottom: 12),
                      child: PostCard(
                        key: ValueKey(
                          '${post.communityId ?? 'posts'}/${post.id}',
                        ),
                        post: post,
                        user: widget.user,
                        repository: widget.repository,
                        onOpenProfile: widget.onOpenProfile,
                      ),
                    ),
                  ),
                Padding(
                  padding: const EdgeInsets.fromLTRB(16, 18, 16, 10),
                  child: _SuggestedPeople(
                    currentUid: widget.user.uid,
                    currentName: widget.user.displayName ?? 'Member',
                    currentPhoto: widget.user.photoURL ?? '',
                    following: following,
                    repository: widget.repository,
                    onOpenProfile: widget.onOpenProfile,
                  ),
                ),
                if (_hasMore)
                  Center(
                    child: Padding(
                      padding: const EdgeInsets.symmetric(vertical: 10),
                      child: TextButton(
                        onPressed: _loadingMore ? null : _loadOlderPosts,
                        child: Text(
                          _loadingMore ? 'Loading…' : 'Load older posts',
                        ),
                      ),
                    ),
                  ),
              ],
            );
          },
        );
      },
    );
  }
}

class _StoriesRow extends StatefulWidget {
  const _StoriesRow({required this.user, required this.repository});

  final User user;
  final ChatLedgerRepository repository;

  @override
  State<_StoriesRow> createState() => _StoriesRowState();
}

class _StartThreadPrompt extends StatelessWidget {
  const _StartThreadPrompt({required this.user, required this.onTap});

  final User user;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Material(
      color: theme.colorScheme.surface,
      borderRadius: BorderRadius.circular(18),
      child: InkWell(
        onTap: onTap,
        borderRadius: BorderRadius.circular(18),
        child: Container(
          padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 13),
          decoration: BoxDecoration(
            border: Border.all(color: theme.colorScheme.outlineVariant),
            borderRadius: BorderRadius.circular(18),
          ),
          child: Row(
            children: [
              UserAvatar(
                name: user.displayName ?? 'Member',
                photoURL: user.photoURL,
                radius: 19,
              ),
              const SizedBox(width: 12),
              Expanded(
                child: Text(
                  'Start a thread...',
                  style: theme.textTheme.bodyLarge?.copyWith(
                    color: theme.colorScheme.onSurfaceVariant,
                  ),
                ),
              ),
              Icon(
                Icons.edit_outlined,
                size: 20,
                color: theme.colorScheme.primary,
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _StoriesRowState extends State<_StoriesRow> {
  late Stream<List<ChatStory>> _stories;
  late final Timer _expiryRefresh;

  @override
  void initState() {
    super.initState();
    _stories = widget.repository.watchStories();
    _expiryRefresh = Timer.periodic(const Duration(seconds: 30), (_) {
      if (mounted) {
        setState(() => _stories = widget.repository.watchStories());
      }
    });
  }

  @override
  void dispose() {
    _expiryRefresh.cancel();
    super.dispose();
  }

  Future<void> _createStory() => showDialog<void>(
    context: context,
    builder: (_) =>
        _StoryComposerDialog(user: widget.user, repository: widget.repository),
  );

  void _viewStory(ChatStory story) {
    if (story.authorUid != widget.user.uid &&
        !story.seenBy.contains(widget.user.uid)) {
      widget.repository
          .markStorySeen(storyId: story.id, uid: widget.user.uid)
          .catchError((Object error) {
            if (mounted) {
              _showSnack(context, 'Could not save story seen status: $error');
            }
          });
    }
    showDialog<void>(
      context: context,
      builder: (_) => _StoryViewerDialog(story: story),
    );
  }

  @override
  Widget build(BuildContext context) {
    return StreamBuilder<List<ChatStory>>(
      stream: _stories,
      builder: (context, snapshot) {
        final now = DateTime.now().millisecondsSinceEpoch;
        final activeStories = (snapshot.data ?? const <ChatStory>[])
            .where((story) => story.isActiveAt(now))
            .toList();
        final authors = <String, ChatStory>{};
        for (final story in activeStories.reversed) {
          authors[story.authorUid] = story;
        }
        final ownStory = authors.remove(widget.user.uid);
        final newStories = authors.values
            .where((story) => !story.seenBy.contains(widget.user.uid))
            .toList();
        final seenStories = authors.values
            .where((story) => story.seenBy.contains(widget.user.uid))
            .toList();
        return Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Align(
              alignment: Alignment.centerLeft,
              child: Text(
                'Stories',
                style: Theme.of(context).textTheme.titleSmall
                    ?.copyWith(fontWeight: FontWeight.w700),
              ),
            ),
            SizedBox(
              height: 94,
              child: ListView(
                scrollDirection: Axis.horizontal,
                children: [
                  _StoryAvatar(
                    name: 'Your story',
                    photoURL: widget.user.photoURL,
                    onTap: ownStory == null
                        ? _createStory
                        : () => _viewStory(ownStory),
                    showAdd: true,
                    onAdd: _createStory,
                  ),
                  for (final story in newStories)
                    _StoryAvatar(
                      name: story.authorName,
                      photoURL: story.authorPhoto.isEmpty
                          ? null
                          : story.authorPhoto,
                      onTap: () => _viewStory(story),
                    ),
                ],
              ),
            ),
            if (seenStories.isNotEmpty) ...[
              const SizedBox(height: 8),
              Align(
                alignment: Alignment.centerLeft,
                child: Text(
                  'Seen',
                  style: Theme.of(context).textTheme.titleSmall
                      ?.copyWith(fontWeight: FontWeight.w700),
                ),
              ),
              SizedBox(
                height: 94,
                child: ListView(
                  scrollDirection: Axis.horizontal,
                  children: [
                    for (final story in seenStories)
                      _StoryAvatar(
                        name: story.authorName,
                        photoURL: story.authorPhoto.isEmpty
                            ? null
                            : story.authorPhoto,
                        onTap: () => _viewStory(story),
                        seen: true,
                      ),
                  ],
                ),
              ),
            ],
            if (snapshot.hasError)
              Padding(
                padding: const EdgeInsets.symmetric(horizontal: 8),
                child: Row(
                  children: [
                    Expanded(
                      child: Text(
                        'Stories couldn’t load: ${snapshot.error}',
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: Theme.of(context).textTheme.bodySmall,
                      ),
                    ),
                    TextButton(
                      onPressed: () => setState(
                        () => _stories = widget.repository.watchStories(),
                      ),
                      child: const Text('Retry'),
                    ),
                  ],
                ),
              ),
          ],
        );
      },
    );
  }
}

class _StoryAvatar extends StatelessWidget {
  const _StoryAvatar({
    required this.name,
    required this.photoURL,
    required this.onTap,
    this.showAdd = false,
    this.onAdd,
    this.seen = false,
  });

  final String name;
  final String? photoURL;
  final VoidCallback onTap;
  final bool showAdd;
  final VoidCallback? onAdd;
  final bool seen;

  @override
  Widget build(BuildContext context) {
    final colors = Theme.of(context).colorScheme;
    return SizedBox(
      width: 76,
      child: InkWell(
        onTap: onTap,
        borderRadius: BorderRadius.circular(14),
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 5, vertical: 3),
          child: Column(
            children: [
              Stack(
                children: [
                  Container(
                    padding: const EdgeInsets.all(2),
                    decoration: BoxDecoration(
                      shape: BoxShape.circle,
                      border: Border.all(
                        color: seen ? colors.outlineVariant : colors.primary,
                        width: 2,
                      ),
                    ),
                    child: UserAvatar(
                      name: name,
                      photoURL: photoURL,
                      radius: 25,
                    ),
                  ),
                  if (showAdd)
                    Positioned(
                      right: 0,
                      bottom: 0,
                      child: Material(
                        color: colors.primary,
                        shape: CircleBorder(
                          side: BorderSide(
                            color: Theme.of(context).scaffoldBackgroundColor,
                            width: 2,
                          ),
                        ),
                        child: InkWell(
                          onTap: onAdd,
                          customBorder: const CircleBorder(),
                          child: Icon(
                            Icons.add_rounded,
                            color: colors.onPrimary,
                            size: 17,
                          ),
                        ),
                      ),
                    ),
                ],
              ),
              const SizedBox(height: 4),
              Text(
                name,
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style: Theme.of(context).textTheme.labelSmall,
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _StoryComposerDialog extends StatefulWidget {
  const _StoryComposerDialog({required this.user, required this.repository});

  final User user;
  final ChatLedgerRepository repository;

  @override
  State<_StoryComposerDialog> createState() => _StoryComposerDialogState();
}

class _StoryComposerDialogState extends State<_StoryComposerDialog> {
  final _controller = TextEditingController();
  bool _publishing = false;
  String? _error;

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  Future<void> _publish() async {
    final text = _controller.text.trim();
    if (text.isEmpty || text.length > 280 || _publishing) return;
    setState(() {
      _publishing = true;
      _error = null;
    });
    try {
      await widget.repository.createStory(
        authorUid: widget.user.uid,
        authorName: widget.user.displayName ?? 'Member',
        authorPhoto: widget.user.photoURL ?? '',
        text: text,
      );
      if (mounted) Navigator.pop(context);
    } catch (error, stackTrace) {
      debugPrint('ChatLedger story publishing failed: $error\n$stackTrace');
      if (mounted) {
        setState(() {
          _publishing = false;
          _error = 'Could not publish your story. Please try again.';
        });
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    return AlertDialog(
      title: const Text('Create a story'),
      content: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          TextField(
            controller: _controller,
            autofocus: true,
            maxLength: 280,
            maxLines: 5,
            decoration: const InputDecoration(
              hintText: 'Share something that lasts 24 hours',
            ),
          ),
          if (_error != null)
            Text(
              _error!,
              style: TextStyle(color: Theme.of(context).colorScheme.error),
            ),
        ],
      ),
      actions: [
        TextButton(
          onPressed: _publishing ? null : () => Navigator.pop(context),
          child: const Text('Cancel'),
        ),
        FilledButton(
          onPressed: _publishing ? null : _publish,
          child: _publishing
              ? const SizedBox(
                  width: 18,
                  height: 18,
                  child: CircularProgressIndicator(strokeWidth: 2),
                )
              : const Text('Share'),
        ),
      ],
    );
  }
}

class _StoryViewerDialog extends StatelessWidget {
  const _StoryViewerDialog({required this.story});

  final ChatStory story;

  @override
  Widget build(BuildContext context) {
    final age = DateTime.now().difference(
      DateTime.fromMillisecondsSinceEpoch(story.createdAtMs),
    );
    final ageLabel = age.inHours > 0
        ? '${age.inHours}h ago'
        : '${age.inMinutes}m ago';
    return AlertDialog(
      title: Row(
        children: [
          UserAvatar(
            name: story.authorName,
            photoURL: story.authorPhoto.isEmpty ? null : story.authorPhoto,
            radius: 20,
          ),
          const SizedBox(width: 10),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(story.authorName, maxLines: 1),
                Text(ageLabel, style: Theme.of(context).textTheme.bodySmall),
              ],
            ),
          ),
        ],
      ),
      content: Text(story.text, style: Theme.of(context).textTheme.titleMedium),
      actions: [
        TextButton(
          onPressed: () => Navigator.pop(context),
          child: const Text('Close'),
        ),
      ],
    );
  }
}

class _SuggestedPeople extends StatelessWidget {
  const _SuggestedPeople({
    required this.currentUid,
    required this.currentName,
    required this.currentPhoto,
    required this.following,
    required this.repository,
    required this.onOpenProfile,
  });

  final String currentUid;
  final String currentName;
  final String currentPhoto;
  final List<String> following;
  final ChatLedgerRepository repository;
  final OpenProfile onOpenProfile;

  @override
  Widget build(BuildContext context) {
    return StreamBuilder<List<ChatProfile>>(
      stream: repository.watchProfiles(),
      builder: (context, snapshot) {
        if (snapshot.hasError) {
          return const _SmallEmpty(text: 'Follow suggestions could not load.');
        }
        if (!snapshot.hasData) return const SizedBox.shrink();
        final suggestions = snapshot.data!
            .where(
              (profile) =>
                  profile.uid != currentUid && !following.contains(profile.uid),
            )
            .take(6)
            .toList();
        if (suggestions.isEmpty) return const SizedBox.shrink();
        return Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              'People to follow',
              style: Theme.of(context).textTheme.titleMedium
                  ?.copyWith(fontWeight: FontWeight.w800),
            ),
            const SizedBox(height: 8),
            SizedBox(
              height: 146,
              child: ListView.separated(
                scrollDirection: Axis.horizontal,
                itemCount: suggestions.length,
                separatorBuilder: (_, _) => const SizedBox(width: 8),
                itemBuilder: (context, index) {
                  final profile = suggestions[index];
                  final name = profile.displayName.isEmpty
                      ? 'ChatLedger member'
                      : profile.displayName;
                  return SizedBox(
                    width: 140,
                    child: Card(
                      child: Padding(
                        padding: const EdgeInsets.all(10),
                        child: Column(
                          children: [
                            GestureDetector(
                              onTap: () => onOpenProfile(profile.uid),
                              child: UserAvatar(
                                name: name,
                                photoURL: profile.photoURL,
                                radius: 25,
                              ),
                            ),
                            const SizedBox(height: 5),
                            Text(
                              name,
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                              style: const TextStyle(
                                fontWeight: FontWeight.w700,
                              ),
                            ),
                            const Spacer(),
                            SizedBox(
                              height: 32,
                              child: FilledButton.tonal(
                                onPressed: () async {
                                  try {
                                    final result = await repository.setFollow(
                                      me: currentUid,
                                      other: profile.uid,
                                      active: true,
                                      actorName: currentName,
                                      actorPhoto: currentPhoto,
                                    );
                                    if (result.notificationError != null &&
                                        context.mounted) {
                                      _showSnack(
                                        context,
                                        'Follow saved, but its notification failed (${result.notificationError}).',
                                      );
                                    }
                                  } catch (error) {
                                    if (context.mounted) {
                                      _showSnack(
                                        context,
                                        'Could not follow this person: $error',
                                      );
                                    }
                                  }
                                },
                                child: const Text('Follow'),
                              ),
                            ),
                          ],
                        ),
                      ),
                    ),
                  );
                },
              ),
            ),
          ],
        );
      },
    );
  }
}

class SearchScreen extends StatefulWidget {
  const SearchScreen({
    required this.user,
    required this.repository,
    required this.onOpenProfile,
    super.key,
  });

  final User user;
  final ChatLedgerRepository repository;
  final OpenProfile onOpenProfile;

  @override
  State<SearchScreen> createState() => _SearchScreenState();
}

class _SearchScreenState extends State<SearchScreen> {
  final _searchController = TextEditingController();
  bool _searchPeople = false;

  @override
  void dispose() {
    _searchController.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final query = _searchController.text.trim().toLowerCase();
    return Column(
      children: [
        Padding(
          padding: const EdgeInsets.fromLTRB(16, 10, 16, 12),
          child: Column(
            children: [
              TextField(
                controller: _searchController,
                onChanged: (_) => setState(() {}),
                decoration: InputDecoration(
                  hintText: _searchPeople
                      ? 'Search people'
                      : 'Search threads and people',
                  prefixIcon: const Icon(Icons.search_rounded),
                  suffixIcon: query.isEmpty
                      ? null
                      : IconButton(
                          onPressed: () {
                            _searchController.clear();
                            setState(() {});
                          },
                          icon: const Icon(Icons.close_rounded),
                        ),
                ),
              ),
              const SizedBox(height: 10),
              Align(
                alignment: Alignment.centerLeft,
                child: SegmentedButton<bool>(
                  segments: const [
                    ButtonSegment(value: false, label: Text('Threads')),
                    ButtonSegment(value: true, label: Text('People')),
                  ],
                  selected: {_searchPeople},
                  showSelectedIcon: false,
                  onSelectionChanged: (selection) =>
                      setState(() => _searchPeople = selection.first),
                ),
              ),
            ],
          ),
        ),
        Expanded(
          child: query.isEmpty
              ? const _EmptyState(
                  icon: Icons.travel_explore_rounded,
                  title: 'Find your next conversation',
                  message: 'Search for a topic, thread, or community member.',
                )
              : _searchPeople
              ? _PeopleResults(
                  query: query,
                  user: widget.user,
                  repository: widget.repository,
                  onOpenProfile: widget.onOpenProfile,
                )
              : _PostResults(
                  query: query,
                  user: widget.user,
                  repository: widget.repository,
                  onOpenProfile: widget.onOpenProfile,
                ),
        ),
      ],
    );
  }
}

class _PostResults extends StatelessWidget {
  const _PostResults({
    required this.query,
    required this.user,
    required this.repository,
    required this.onOpenProfile,
  });

  final String query;
  final User user;
  final ChatLedgerRepository repository;
  final OpenProfile onOpenProfile;

  @override
  Widget build(BuildContext context) {
    return StreamBuilder<List<ChatPost>>(
      stream: repository.watchAllPosts(user.uid),
      builder: (context, snapshot) {
        if (snapshot.hasError) {
          return const _ErrorState(
            title: 'Search isn’t available',
            message: 'Check your connection and try again.',
          );
        }
        if (!snapshot.hasData) return const _LoadingState();
        final matches = snapshot.data!
            .where(
              (post) =>
                  post.content.toLowerCase().contains(query) ||
                  post.authorName.toLowerCase().contains(query),
            )
            .toList();
        if (matches.isEmpty) {
          return _EmptyState(
            icon: Icons.search_off_rounded,
            title: 'No matching threads',
            message: 'Try a different name or search term.',
          );
        }
        return ListView.separated(
          padding: const EdgeInsets.fromLTRB(16, 0, 16, 18),
          itemCount: matches.length,
          separatorBuilder: (_, _) => const SizedBox(height: 12),
          itemBuilder: (context, index) {
            final post = matches[index];
            return PostCard(
              key: ValueKey('${post.id}-${post.authorUid}'),
              post: post,
              user: user,
              repository: repository,
              onOpenProfile: onOpenProfile,
            );
          },
        );
      },
    );
  }
}

class _PeopleResults extends StatelessWidget {
  const _PeopleResults({
    required this.query,
    required this.user,
    required this.repository,
    required this.onOpenProfile,
  });

  final String query;
  final User user;
  final ChatLedgerRepository repository;
  final OpenProfile onOpenProfile;

  @override
  Widget build(BuildContext context) {
    return StreamBuilder<List<ChatProfile>>(
      stream: repository.watchProfiles(),
      builder: (context, snapshot) {
        if (snapshot.hasError) {
          return const _ErrorState(
            title: 'People couldn’t load',
            message: 'Check your connection and try again.',
          );
        }
        if (!snapshot.hasData) return const _LoadingState();
        final matches = snapshot.data!
            .where(
              (profile) =>
                  profile.uid != user.uid &&
                  profile.displayName.toLowerCase().contains(query),
            )
            .toList();
        if (matches.isEmpty) {
          return _EmptyState(
            icon: Icons.person_search_rounded,
            title: 'No people found',
            message: 'Try searching by another name.',
          );
        }
        return ListView.separated(
          padding: const EdgeInsets.fromLTRB(16, 0, 16, 18),
          itemCount: matches.length,
          separatorBuilder: (_, _) => const SizedBox(height: 8),
          itemBuilder: (context, index) {
            final profile = matches[index];
            return _PersonTile(
              profile: profile,
              onTap: () => onOpenProfile(profile.uid),
            );
          },
        );
      },
    );
  }
}

class CommunitiesScreen extends StatelessWidget {
  const CommunitiesScreen({
    required this.user,
    required this.repository,
    required this.onOpenProfile,
    super.key,
  });

  final User user;
  final ChatLedgerRepository repository;
  final OpenProfile onOpenProfile;

  Future<void> _createCommunity(BuildContext context) async {
    final details = await showDialog<(String, String)>(
      context: context,
      builder: (_) => const _CreateCommunityDialog(),
    );
    if (!context.mounted) return;
    if (details == null) return;
    try {
      final id = 'com-${DateTime.now().millisecondsSinceEpoch}';
      await repository.createCommunity(
        id: id,
        name: details.$1,
        description: details.$2,
        ownerUid: user.uid,
      );
    } catch (_) {
      if (context.mounted) {
        _showSnack(
          context,
          'Could not create the community. Please try again.',
        );
      }
    }
  }

  Future<void> _setMembership(
    BuildContext context,
    ChatCommunity community,
    bool joined,
  ) async {
    try {
      await repository.setCommunityMembership(
        communityId: community.id,
        uid: user.uid,
        joined: joined,
      );
    } catch (_) {
      if (context.mounted) {
        _showSnack(
          context,
          joined
              ? 'Could not join this community.'
              : 'Could not leave this community.',
        );
      }
    }
  }

  void _openCommunity(BuildContext context, ChatCommunity community) {
    Navigator.of(context).push(
      MaterialPageRoute<void>(
        builder: (_) => CommunityDetailScreen(
          community: community,
          user: user,
          repository: repository,
          onOpenProfile: onOpenProfile,
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return StreamBuilder<List<ChatCommunity>>(
      stream: repository.watchCommunities(),
      builder: (context, snapshot) {
        if (snapshot.hasError) {
          return const _ErrorState(
            title: 'Communities couldn’t load',
            message: 'Check your connection and try again.',
          );
        }
        if (!snapshot.hasData) return const _LoadingState();
        final communities = snapshot.data!;
        final joined = communities
            .where((community) => community.members.contains(user.uid))
            .toList();
        final discover = communities
            .where((community) => !community.members.contains(user.uid))
            .toList();
        return ListView(
          padding: const EdgeInsets.fromLTRB(16, 12, 16, 28),
          children: [
            Row(
              children: [
                Expanded(
                  child: Text(
                    'Find your people',
                    style: theme.textTheme.headlineSmall?.copyWith(
                      fontWeight: FontWeight.w800,
                    ),
                  ),
                ),
                FilledButton.tonalIcon(
                  onPressed: () => _createCommunity(context),
                  icon: const Icon(Icons.add_rounded),
                  label: const Text('Create'),
                ),
              ],
            ),
            const SizedBox(height: 5),
            Text(
              'Join a community or start one around something you care about.',
              style: TextStyle(color: theme.colorScheme.onSurfaceVariant),
            ),
            const SizedBox(height: 22),
            _SectionHeading(title: 'Your communities', count: joined.length),
            const SizedBox(height: 10),
            if (joined.isEmpty)
              const _SmallEmpty(
                text: 'You haven’t joined a community yet. Find one below.',
              )
            else
              ...joined.map(
                (community) => Padding(
                  padding: const EdgeInsets.only(bottom: 10),
                  child: _CommunityCard(
                    community: community,
                    joined: true,
                    isAdmin: community.isAdmin(user.uid),
                    canLeave: community.ownerUid != user.uid,
                    onOpen: () => _openCommunity(context, community),
                    onMembership: () =>
                        _setMembership(context, community, false),
                  ),
                ),
              ),
            const SizedBox(height: 12),
            _SectionHeading(title: 'Discover', count: discover.length),
            const SizedBox(height: 10),
            if (discover.isEmpty)
              const _SmallEmpty(
                text: 'No new communities right now. Start one of your own.',
              )
            else
              ...discover.map(
                (community) => Padding(
                  padding: const EdgeInsets.only(bottom: 10),
                  child: _CommunityCard(
                    community: community,
                    joined: false,
                    isAdmin: false,
                    canLeave: false,
                    onOpen: () => _openCommunity(context, community),
                    onMembership: () =>
                        _setMembership(context, community, true),
                  ),
                ),
              ),
          ],
        );
      },
    );
  }
}

class CommunityDetailScreen extends StatelessWidget {
  const CommunityDetailScreen({
    required this.community,
    required this.user,
    required this.repository,
    required this.onOpenProfile,
    super.key,
  });

  final ChatCommunity community;
  final User user;
  final ChatLedgerRepository repository;
  final OpenProfile onOpenProfile;

  void _showMembers(BuildContext context, ChatCommunity currentCommunity) {
    Navigator.of(context).push(
      MaterialPageRoute<void>(
        builder: (_) => CommunityMembersScreen(
          communityId: currentCommunity.id,
          currentUser: user,
          repository: repository,
          onOpenProfile: onOpenProfile,
        ),
      ),
    );
  }

  Future<void> _editCommunity(
    BuildContext context,
    ChatCommunity currentCommunity,
  ) async {
    final details = await showDialog<(String, String)>(
      context: context,
      builder: (_) => _EditCommunityDialog(community: currentCommunity),
    );
    if (details == null || !context.mounted) return;
    try {
      await repository.updateCommunityDetails(
        communityId: currentCommunity.id,
        name: details.$1,
        description: details.$2,
      );
    } catch (error) {
      if (context.mounted) {
        _showSnack(context, 'Could not update community: $error');
      }
    }
  }

  Future<void> _setMembership(
    BuildContext context,
    ChatCommunity currentCommunity,
    bool joined,
  ) async {
    try {
      await repository.setCommunityMembership(
        communityId: currentCommunity.id,
        uid: user.uid,
        joined: joined,
      );
    } catch (error) {
      if (context.mounted) {
        _showSnack(context, 'Could not update membership: $error');
      }
    }
  }

  Future<void> _setPrivacy(
    BuildContext context,
    ChatCommunity currentCommunity,
  ) async {
    try {
      await repository.setCommunityPrivacy(
        communityId: currentCommunity.id,
        isPrivate: !currentCommunity.isPrivate,
      );
      if (context.mounted) {
        _showSnack(
          context,
          currentCommunity.isPrivate
              ? 'Community is now public.'
              : 'Community is now private.',
        );
      }
    } catch (error) {
      if (context.mounted) {
        _showSnack(context, 'Could not change community visibility: $error');
      }
    }
  }

  Future<void> _toggleCommunityMute(
    BuildContext context,
    String communityId,
  ) async {
    try {
      final profile = await repository.watchProfile(user.uid).first;
      final muted = profile.mutedCommunityIds.contains(communityId);
      await repository.setProfileListMembership(
        uid: user.uid,
        field: 'mutedCommunityIds',
        value: communityId,
        active: !muted,
      );
      if (context.mounted) {
        _showSnack(
          context,
          muted ? 'Community unmuted.' : 'Community muted in your feed.',
        );
      }
    } catch (error) {
      if (context.mounted) {
        _showSnack(context, 'Could not mute this community: $error');
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    return StreamBuilder<List<ChatCommunity>>(
      stream: repository.watchCommunities(),
      builder: (context, snapshot) {
        final currentCommunity = snapshot.data
            ?.where((item) => item.id == community.id)
            .firstOrNull;
        if (snapshot.hasError) {
          return const Scaffold(
            body: _ErrorState(
              title: 'Community details couldn’t load',
              message: 'Check your connection and try again.',
            ),
          );
        }
        if (currentCommunity == null) {
          return const Scaffold(body: _LoadingState());
        }
        final isMember = currentCommunity.members.contains(user.uid);
        final isAdmin = currentCommunity.isAdmin(user.uid);
        return Scaffold(
          appBar: AppBar(
            title: Text(
              currentCommunity.name,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
            ),
            actions: [
              IconButton(
                tooltip: 'Manage members',
                onPressed: () => _showMembers(context, currentCommunity),
                icon: const Icon(Icons.groups_outlined),
              ),
              StreamBuilder<ChatProfile>(
                stream: repository.watchProfile(user.uid),
                builder: (context, profileSnapshot) => PopupMenuButton<String>(
                  tooltip: 'Community options',
                  onSelected: (action) {
                    if (action == 'edit') {
                      _editCommunity(context, currentCommunity);
                    } else if (action == 'members') {
                      _showMembers(context, currentCommunity);
                    } else if (action == 'privacy') {
                      _setPrivacy(context, currentCommunity);
                    } else if (action == 'mute') {
                      _toggleCommunityMute(context, currentCommunity.id);
                    }
                  },
                  itemBuilder: (context) => [
                    if (isAdmin) ...[
                      const PopupMenuItem(
                        value: 'edit',
                        child: Text('Edit community'),
                      ),
                      const PopupMenuItem(
                        value: 'members',
                        child: Text('Manage members and admins'),
                      ),
                      PopupMenuItem(
                        value: 'privacy',
                        child: Text(
                          currentCommunity.isPrivate
                              ? 'Make community public'
                              : 'Make community private',
                        ),
                      ),
                    ],
                    PopupMenuItem(
                      value: 'mute',
                      child: Text(
                        profileSnapshot.data?.mutedCommunityIds.contains(
                                  currentCommunity.id,
                                ) ==
                                true
                            ? 'Unmute community'
                            : 'Mute community',
                      ),
                    ),
                  ],
                ),
              ),
            ],
          ),
          body: ResponsiveContent(
            maxWidth: 840,
            child: ListView(
              padding: const EdgeInsets.fromLTRB(16, 12, 16, 90),
              children: [
                _CommunityInfoCard(
                  community: currentCommunity,
                  repository: repository,
                ),
                const SizedBox(height: 12),
                if (!isMember)
                  FilledButton.icon(
                    onPressed: () =>
                        _setMembership(context, currentCommunity, true),
                    icon: const Icon(Icons.group_add_outlined),
                    label: const Text('Join community'),
                  ),
                if (!isMember && currentCommunity.isPrivate)
                  const Padding(
                    padding: EdgeInsets.symmetric(vertical: 18),
                    child: Text(
                      'This is a private community. Join to view its posts.',
                      textAlign: TextAlign.center,
                    ),
                  ),
                if (isMember || !currentCommunity.isPrivate)
                  StreamBuilder<List<ChatPost>>(
                    stream: repository.watchPosts(
                      communityId: currentCommunity.id,
                    ),
                    builder: (context, postsSnapshot) {
                      if (postsSnapshot.hasError) {
                        return const _ErrorState(
                          title: 'Community posts couldn’t load',
                          message: 'Check your connection and try again.',
                        );
                      }
                      if (!postsSnapshot.hasData) {
                        return const _LoadingState();
                      }
                      final visiblePosts = postsSnapshot.data!
                          .where(
                            (post) =>
                                post.visibleTo.isEmpty ||
                                post.visibleTo.contains(user.uid),
                          )
                          .toList();
                      if (visiblePosts.isEmpty) {
                        return const _EmptyState(
                          icon: Icons.forum_outlined,
                          title: 'No threads here yet',
                          message: 'Start a conversation with your community.',
                        );
                      }
                      return Column(
                        children: [
                          for (final post in visiblePosts)
                            Padding(
                              padding: const EdgeInsets.only(bottom: 12),
                              child: PostCard(
                                key: ValueKey(post.id),
                                post: post,
                                user: user,
                                repository: repository,
                                communityId: currentCommunity.id,
                                onOpenProfile: onOpenProfile,
                              ),
                            ),
                        ],
                      );
                    },
                  ),
              ],
            ),
          ),
          floatingActionButton: isMember
              ? FloatingActionButton.extended(
                  onPressed: () => showComposeSheet(
                    context: context,
                    repository: repository,
                    user: user,
                    communityId: currentCommunity.id,
                  ),
                  icon: const Icon(Icons.edit_rounded),
                  label: const Text('Start a thread'),
                )
              : null,
        );
      },
    );
  }
}

class _CommunityInfoCard extends StatelessWidget {
  const _CommunityInfoCard({required this.community, required this.repository});

  final ChatCommunity community;
  final ChatLedgerRepository repository;

  @override
  Widget build(BuildContext context) {
    return StreamBuilder<List<ChatProfile>>(
      stream: repository.watchProfiles(),
      builder: (context, snapshot) {
        final profiles = snapshot.data ?? const <ChatProfile>[];
        String memberName(String uid) {
          final profile = profiles.where((item) => item.uid == uid).firstOrNull;
          final name = profile?.displayName.trim();
          return name == null || name.isEmpty ? 'ChatLedger member' : name;
        }

        final admins = community.admins.map(memberName).toSet().join(', ');
        return Card(
          child: Padding(
            padding: const EdgeInsets.all(16),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                if (community.description.isNotEmpty)
                  Text(community.description),
                const SizedBox(height: 12),
                Text('Created by ${memberName(community.ownerUid)}'),
                const SizedBox(height: 4),
                Text('Admins: $admins'),
                const SizedBox(height: 4),
                Text(
                  '${community.members.length} members · created ${_communityDate(community.createdAtMs)}',
                  style: Theme.of(context).textTheme.bodySmall,
                ),
                const SizedBox(height: 4),
                Text(
                  community.isPrivate
                      ? 'Private · join to view posts'
                      : 'Public · anyone can explore posts',
                  style: Theme.of(context).textTheme.bodySmall,
                ),
              ],
            ),
          ),
        );
      },
    );
  }
}

class CommunityMembersScreen extends StatelessWidget {
  const CommunityMembersScreen({
    required this.communityId,
    required this.currentUser,
    required this.repository,
    required this.onOpenProfile,
    super.key,
  });

  final String communityId;
  final User currentUser;
  final ChatLedgerRepository repository;
  final OpenProfile onOpenProfile;

  Future<void> _runMemberAction(
    BuildContext context,
    ChatCommunity community,
    String memberUid,
    String action,
  ) async {
    try {
      if (action == 'remove') {
        final confirmed = await showDialog<bool>(
          context: context,
          builder: (dialogContext) => AlertDialog(
            title: const Text('Remove member?'),
            content: const Text(
              'This member will lose access to the community posts.',
            ),
            actions: [
              TextButton(
                onPressed: () => Navigator.pop(dialogContext, false),
                child: const Text('Cancel'),
              ),
              FilledButton(
                onPressed: () => Navigator.pop(dialogContext, true),
                child: const Text('Remove'),
              ),
            ],
          ),
        );
        if (confirmed != true) return;
        await repository.removeCommunityMember(
          communityId: community.id,
          memberUid: memberUid,
        );
      } else {
        await repository.setCommunityAdmin(
          communityId: community.id,
          memberUid: memberUid,
          isAdmin: action == 'make-admin',
        );
      }
    } catch (error) {
      if (context.mounted) {
        _showSnack(context, 'Could not update community member: $error');
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    return StreamBuilder<List<ChatCommunity>>(
      stream: repository.watchCommunities(),
      builder: (context, communitySnapshot) {
        final community = communitySnapshot.data
            ?.where((item) => item.id == communityId)
            .firstOrNull;
        if (communitySnapshot.hasError) {
          return const Scaffold(
            body: _ErrorState(
              title: 'Members couldn’t load',
              message: 'Check your connection and try again.',
            ),
          );
        }
        if (community == null) {
          return const Scaffold(body: _LoadingState());
        }
        return Scaffold(
          appBar: AppBar(title: Text('${community.name} members')),
          body: StreamBuilder<List<ChatProfile>>(
            stream: repository.watchProfiles(),
            builder: (context, profilesSnapshot) {
              if (profilesSnapshot.hasError) {
                return const _ErrorState(
                  title: 'Member profiles couldn’t load',
                  message: 'Check your connection and try again.',
                );
              }
              if (!profilesSnapshot.hasData) return const _LoadingState();
              final profiles = {
                for (final profile in profilesSnapshot.data!)
                  profile.uid: profile,
              };
              final isOwner = community.ownerUid == currentUser.uid;
              final canManage = community.isAdmin(currentUser.uid);
              return ResponsiveContent(
                maxWidth: 760,
                child: ListView.separated(
                  padding: const EdgeInsets.all(14),
                  itemCount: community.members.length,
                  separatorBuilder: (_, _) => const SizedBox(height: 8),
                  itemBuilder: (context, index) {
                    final memberUid = community.members[index];
                    final profile = profiles[memberUid];
                    final isMemberOwner = memberUid == community.ownerUid;
                    final isMemberAdmin = community.isAdmin(memberUid);
                    final canManageThisMember =
                        canManage &&
                        !isMemberOwner &&
                        (isOwner || !isMemberAdmin);
                    final role = isMemberOwner
                        ? 'Creator · admin'
                        : isMemberAdmin
                        ? 'Admin'
                        : 'Member';
                    return Card(
                      child: ListTile(
                        leading: UserAvatar(
                          name: profile?.displayName ?? 'ChatLedger member',
                          photoURL: profile?.photoURL,
                        ),
                        title: Text(
                          profile?.displayName.isNotEmpty == true
                              ? profile!.displayName
                              : 'ChatLedger member',
                        ),
                        subtitle: Text(role),
                        onTap: () => onOpenProfile(memberUid),
                        trailing: canManageThisMember
                            ? PopupMenuButton<String>(
                                tooltip: 'Member actions',
                                onSelected: (action) => _runMemberAction(
                                  context,
                                  community,
                                  memberUid,
                                  action,
                                ),
                                itemBuilder: (context) => [
                                  if (isOwner)
                                    PopupMenuItem(
                                      value: isMemberAdmin
                                          ? 'remove-admin'
                                          : 'make-admin',
                                      child: Text(
                                        isMemberAdmin
                                            ? 'Remove admin role'
                                            : 'Make admin',
                                      ),
                                    ),
                                  const PopupMenuItem(
                                    value: 'remove',
                                    child: Text('Remove member'),
                                  ),
                                ],
                              )
                            : null,
                      ),
                    );
                  },
                ),
              );
            },
          ),
        );
      },
    );
  }
}

class _EditCommunityDialog extends StatefulWidget {
  const _EditCommunityDialog({required this.community});

  final ChatCommunity community;

  @override
  State<_EditCommunityDialog> createState() => _EditCommunityDialogState();
}

class _EditCommunityDialogState extends State<_EditCommunityDialog> {
  final _formKey = GlobalKey<FormState>();
  late final TextEditingController _nameController;
  late final TextEditingController _descriptionController;

  @override
  void initState() {
    super.initState();
    _nameController = TextEditingController(text: widget.community.name);
    _descriptionController = TextEditingController(
      text: widget.community.description,
    );
  }

  @override
  void dispose() {
    _nameController.dispose();
    _descriptionController.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return AlertDialog(
      title: const Text('Edit community'),
      content: Form(
        key: _formKey,
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            TextFormField(
              controller: _nameController,
              maxLength: 50,
              decoration: const InputDecoration(labelText: 'Name'),
              validator: (value) => (value ?? '').trim().length < 2
                  ? 'Use at least 2 characters.'
                  : null,
            ),
            TextFormField(
              controller: _descriptionController,
              maxLength: 300,
              minLines: 2,
              maxLines: 4,
              decoration: const InputDecoration(labelText: 'Description'),
            ),
          ],
        ),
      ),
      actions: [
        TextButton(
          onPressed: () => Navigator.pop(context),
          child: const Text('Cancel'),
        ),
        FilledButton(
          onPressed: () {
            if (!_formKey.currentState!.validate()) return;
            Navigator.pop(context, (
              _nameController.text.trim(),
              _descriptionController.text.trim(),
            ));
          },
          child: const Text('Save'),
        ),
      ],
    );
  }
}

class SavedScreen extends StatelessWidget {
  const SavedScreen({
    required this.user,
    required this.repository,
    required this.onOpenProfile,
    this.likedOnly = false,
    this.archivedOnly = false,
    super.key,
  });

  final User user;
  final ChatLedgerRepository repository;
  final OpenProfile onOpenProfile;
  final bool likedOnly;
  final bool archivedOnly;

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: Text(
          archivedOnly
              ? 'Archive'
              : likedOnly
              ? 'Liked threads'
              : 'Saved threads',
        ),
      ),
      body: StreamBuilder<List<ChatPost>>(
        stream: repository.watchAllPosts(user.uid),
        builder: (context, snapshot) {
          if (snapshot.hasError) {
            return const _ErrorState(
              title: 'Saved threads couldn’t load',
              message: 'Check your connection and try again.',
            );
          }
          if (!snapshot.hasData) return const _LoadingState();
          final saved = snapshot.data!
              .where(
                (post) => archivedOnly
                    ? post.archivedBy.contains(user.uid)
                    : !post.archivedBy.contains(post.authorUid) &&
                          (likedOnly
                              ? post.likes.contains(user.uid)
                              : post.saves.contains(user.uid)),
              )
              .toList();
          if (saved.isEmpty) {
            return _EmptyState(
              icon: Icons.bookmark_border_rounded,
              title: archivedOnly
                  ? 'Your archive is empty'
                  : likedOnly
                  ? 'No liked threads yet'
                  : 'Your saved threads live here',
              message: archivedOnly
                  ? 'Threads you archive will be kept here.'
                  : likedOnly
                  ? 'Threads you like will appear here.'
                  : 'Bookmark a thread to come back to it anytime.',
            );
          }
          return ResponsiveContent(
            child: ListView.separated(
              padding: const EdgeInsets.fromLTRB(16, 14, 16, 24),
              itemCount: saved.length,
              separatorBuilder: (_, _) => const SizedBox(height: 12),
              itemBuilder: (context, index) => PostCard(
                key: ValueKey('${saved[index].id}-${saved[index].authorUid}'),
                post: saved[index],
                user: user,
                repository: repository,
                onOpenProfile: onOpenProfile,
              ),
            ),
          );
        },
      ),
    );
  }
}

class ProfileScreen extends StatelessWidget {
  const ProfileScreen({
    required this.uid,
    required this.currentUser,
    required this.repository,
    required this.onOpenProfile,
    required this.onOpenMessage,
    required this.darkMode,
    required this.onToggleTheme,
    super.key,
  });

  final String uid;
  final User currentUser;
  final ChatLedgerRepository repository;
  final OpenProfile onOpenProfile;
  final OpenProfile onOpenMessage;
  final bool darkMode;
  final VoidCallback onToggleTheme;

  Future<void> _editProfile(BuildContext context, ChatProfile profile) async {
    await showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      useSafeArea: true,
      showDragHandle: true,
      builder: (_) => ResponsiveContent(
        maxWidth: 620,
        child: _ProfileEditorSheet(
          profile: profile,
          currentUser: currentUser,
          repository: repository,
        ),
      ),
    );
  }

  Future<void> _toggleFollow(BuildContext context, bool following) async {
    try {
      final result = await repository.setFollow(
        me: currentUser.uid,
        other: uid,
        active: !following,
        actorName: currentUser.displayName ?? 'Member',
        actorPhoto: currentUser.photoURL ?? '',
      );
      if (result.notificationError != null && context.mounted) {
        _showSnack(
          context,
          'Follow saved, but its notification failed (${result.notificationError}).',
        );
      }
    } catch (error) {
      if (context.mounted) {
        _showSnack(context, 'Could not update your follow: $error');
      }
    }
  }

  Future<void> _showAboutProfile(BuildContext context, ChatProfile profile) {
    final joined = profile.createdAtMs > 0
        ? _communityDate(profile.createdAtMs)
        : 'Date unavailable';
    return showDialog<void>(
      context: context,
      builder: (context) => AlertDialog(
        title: const Text('About this profile'),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              'Username: ${profile.username.isEmpty ? 'Not set' : '@${profile.username}'}',
            ),
            const SizedBox(height: 8),
            Text('Bio: ${profile.bio.isEmpty ? 'No bio added' : profile.bio}'),
            const SizedBox(height: 8),
            Text(
              'Website: ${profile.website.isEmpty ? 'Not set' : profile.website}',
            ),
            const SizedBox(height: 8),
            Text(
              'Location: ${profile.location.isEmpty ? 'Not set' : profile.location}',
            ),
            const SizedBox(height: 8),
            Text('Joined: $joined'),
          ],
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(context),
            child: const Text('Close'),
          ),
        ],
      ),
    );
  }

  Future<void> _showProfileControls(
    BuildContext context,
    ChatProfile profile,
  ) async {
    final own = await repository.watchProfile(currentUser.uid).first;
    if (!context.mounted) return;
    final options = [
      ('mutedUids', 'Mute user', own.mutedUids),
      ('restrictedUids', 'Restrict', own.restrictedUids),
      ('blockedUids', 'Block user', own.blockedUids),
    ];
    await showModalBottomSheet<void>(
      context: context,
      showDragHandle: true,
      builder: (sheetContext) => SafeArea(
        child: ListView(
          shrinkWrap: true,
          children: [
            for (final option in options)
              ListTile(
                leading: Icon(
                  option.$1 == 'blockedUids'
                      ? Icons.block_outlined
                      : option.$1 == 'mutedUids'
                      ? Icons.volume_off_outlined
                      : option.$1 == 'restrictedUids'
                      ? Icons.shield_outlined
                      : Icons.shield_outlined,
                ),
                title: Text(
                  option.$2 == 'Block user' && option.$3.contains(profile.uid)
                      ? 'Unblock user'
                      : option.$3.contains(profile.uid)
                      ? 'Remove ${option.$2.toLowerCase()}'
                      : option.$2,
                ),
                onTap: () async {
                  final active = !option.$3.contains(profile.uid);
                  if (option.$1 == 'blockedUids' && active) {
                    final confirmed =
                        await showDialog<bool>(
                          context: sheetContext,
                          builder: (context) => AlertDialog(
                            title: const Text('Block this user?'),
                            content: Text(
                              '${profile.displayName} will be hidden from your feed and you will not be able to follow or message them.',
                            ),
                            actions: [
                              TextButton(
                                onPressed: () => Navigator.pop(context, false),
                                child: const Text('Cancel'),
                              ),
                              FilledButton(
                                onPressed: () => Navigator.pop(context, true),
                                child: const Text('Block'),
                              ),
                            ],
                          ),
                        ) ??
                        false;
                    if (!sheetContext.mounted || !confirmed) return;
                  }
                  Navigator.pop(sheetContext);
                  try {
                    await repository.setProfileListMembership(
                      uid: currentUser.uid,
                      field: option.$1,
                      value: profile.uid,
                      active: active,
                    );
                    if (context.mounted) {
                      _showSnack(
                        context,
                        active
                            ? '${option.$2} updated.'
                            : '${option.$2} removed.',
                      );
                    }
                  } catch (error) {
                    if (context.mounted) {
                      _showSnack(
                        context,
                        'Could not update this setting: $error',
                      );
                    }
                  }
                },
              ),
            ListTile(
              leading: const Icon(Icons.info_outline_rounded),
              title: const Text('About this profile'),
              onTap: () {
                Navigator.pop(sheetContext);
                _showAboutProfile(context, profile);
              },
            ),
          ],
        ),
      ),
    );
  }

  void _openUserList(BuildContext context, String title, List<String> uids) {
    Navigator.of(context).push(
      MaterialPageRoute<void>(
        builder: (_) => _ProfileListScreen(
          title: title,
          uids: uids,
          repository: repository,
          onOpenProfile: onOpenProfile,
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final isMe = uid == currentUser.uid;
    return StreamBuilder<ChatProfile>(
      stream: repository.watchProfile(uid),
      builder: (context, profileSnapshot) {
        if (profileSnapshot.hasError) {
          return const _ErrorState(
            title: 'Profile couldn’t load',
            message: 'Check your connection and try again.',
          );
        }
        if (!profileSnapshot.hasData) return const _LoadingState();
        final profile = profileSnapshot.data!;
        final name = profile.displayName.isNotEmpty
            ? profile.displayName
            : (isMe ? currentUser.displayName : null) ?? 'ChatLedger member';
        final photoURL = profile.photoURL.isNotEmpty
            ? profile.photoURL
            : (isMe ? currentUser.photoURL : null);
        return StreamBuilder<List<ChatPost>>(
          stream: repository.watchAllPosts(currentUser.uid),
          builder: (context, postsSnapshot) {
            final allPosts = postsSnapshot.data ?? const <ChatPost>[];
            final posts = allPosts
                .where(
                  (post) =>
                      post.authorUid == uid && !post.archivedBy.contains(uid),
                )
                .toList();
            final likes = posts.fold<int>(
              0,
              (total, post) => total + post.likes.length,
            );
            final authoredPost = posts.isEmpty
                ? null
                : posts.firstWhere(
                    (post) => post.authorUid == uid,
                    orElse: () => posts.first,
                  );
            final displayName = name == 'ChatLedger member'
                ? authoredPost?.authorName ?? name
                : name;
            final displayPhoto =
                photoURL ??
                (authoredPost?.authorPhoto.isNotEmpty == true
                    ? authoredPost!.authorPhoto
                    : null);
            return ListView(
              padding: const EdgeInsets.fromLTRB(18, 14, 18, 28),
              children: [
                Card(
                  child: Padding(
                    padding: const EdgeInsets.all(20),
                    child: Column(
                      children: [
                        if (profile.coverPhotoURL.isNotEmpty) ...[
                          ClipRRect(
                            borderRadius: BorderRadius.circular(14),
                            child: Image.network(
                              profile.coverPhotoURL,
                              height: 110,
                              width: double.infinity,
                              fit: BoxFit.cover,
                              errorBuilder: (_, _, _) => const SizedBox(
                                height: 24,
                                child: Center(
                                  child: Icon(
                                    Icons.image_not_supported_outlined,
                                  ),
                                ),
                              ),
                            ),
                          ),
                          const SizedBox(height: 14),
                        ],
                        UserAvatar(
                          name: displayName,
                          photoURL: displayPhoto,
                          radius: 42,
                        ),
                        const SizedBox(height: 12),
                        Text(
                          displayName,
                          style: Theme.of(context).textTheme.titleLarge
                              ?.copyWith(fontWeight: FontWeight.w800),
                        ),
                        if (profile.username.isNotEmpty) ...[
                          const SizedBox(height: 2),
                          Text(
                            '@${profile.username}',
                            style: Theme.of(context).textTheme.bodyMedium
                                ?.copyWith(
                                  color: Theme.of(context)
                                      .colorScheme
                                      .onSurfaceVariant,
                                ),
                          ),
                        ],
                        if (profile.bio.isNotEmpty) ...[
                          const SizedBox(height: 10),
                          Text(profile.bio, textAlign: TextAlign.center),
                        ],
                        if (profile.profileStatus.isNotEmpty) ...[
                          const SizedBox(height: 8),
                          Chip(
                            avatar: const Icon(Icons.circle, size: 8),
                            label: Text(profile.profileStatus),
                            visualDensity: VisualDensity.compact,
                          ),
                        ],
                        if (profile.location.isNotEmpty ||
                            profile.website.isNotEmpty) ...[
                          const SizedBox(height: 8),
                          Wrap(
                            alignment: WrapAlignment.center,
                            spacing: 14,
                            runSpacing: 4,
                            children: [
                              if (profile.location.isNotEmpty)
                                _ProfileMeta(
                                  icon: Icons.location_on_outlined,
                                  label: profile.location,
                                ),
                              if (profile.website.isNotEmpty)
                                _ProfileMeta(
                                  icon: Icons.link_rounded,
                                  label: profile.website,
                                ),
                            ],
                          ),
                        ],
                        const SizedBox(height: 16),
                        Row(
                          children: [
                            Expanded(
                              child: _ProfileStat(
                                label: 'Threads',
                                count: posts.length,
                              ),
                            ),
                            Expanded(
                              child: _ProfileStat(
                                label: 'Followers',
                                count: profile.followers.length,
                                onTap: () => _openUserList(
                                  context,
                                  'Followers',
                                  profile.followers,
                                ),
                              ),
                            ),
                            Expanded(
                              child: _ProfileStat(
                                label: 'Following',
                                count: profile.following.length,
                                onTap: () => _openUserList(
                                  context,
                                  'Following',
                                  profile.following,
                                ),
                              ),
                            ),
                            Expanded(
                              child: _ProfileStat(label: 'Likes', count: likes),
                            ),
                          ],
                        ),
                        const SizedBox(height: 16),
                        if (isMe)
                          Wrap(
                            alignment: WrapAlignment.center,
                            spacing: 8,
                            runSpacing: 8,
                            children: [
                              OutlinedButton.icon(
                                onPressed: () => _editProfile(context, profile),
                                icon: const Icon(Icons.edit_outlined),
                                label: const Text('Edit profile'),
                              ),
                              OutlinedButton.icon(
                                onPressed: () => Navigator.of(context).push(
                                  MaterialPageRoute<void>(
                                    builder: (_) => SavedScreen(
                                      user: currentUser,
                                      repository: repository,
                                      onOpenProfile: onOpenProfile,
                                    ),
                                  ),
                                ),
                                icon: const Icon(Icons.bookmark_border_rounded),
                                label: const Text('Saved'),
                              ),
                              OutlinedButton.icon(
                                onPressed: () => Navigator.of(context).push(
                                  MaterialPageRoute<void>(
                                    builder: (_) => ProfileSettingsScreen(
                                      user: currentUser,
                                      repository: repository,
                                      onOpenProfile: onOpenProfile,
                                      darkMode: darkMode,
                                      onToggleTheme: onToggleTheme,
                                    ),
                                  ),
                                ),
                                icon: const Icon(Icons.settings_outlined),
                                label: const Text('Settings'),
                              ),
                            ],
                          )
                        else
                          Row(
                            mainAxisAlignment: MainAxisAlignment.center,
                            children: [
                              StreamBuilder<bool>(
                                stream: repository.watchFollowRequest(
                                  targetUid: uid,
                                  requesterUid: currentUser.uid,
                                ),
                                builder: (context, requestSnapshot) {
                                  final following = profile.followers.contains(
                                    currentUser.uid,
                                  );
                                  final requested =
                                      requestSnapshot.data == true;
                                  return FilledButton.tonal(
                                    onPressed:
                                        profile.blockedUids.contains(
                                          currentUser.uid,
                                        )
                                        ? null
                                        : () => _toggleFollow(
                                            context,
                                            following || requested,
                                          ),
                                    child: Text(
                                      following
                                          ? 'Following'
                                          : requested
                                          ? 'Requested'
                                          : 'Follow',
                                    ),
                                  );
                                },
                              ),
                              const SizedBox(width: 8),
                              OutlinedButton.icon(
                                onPressed:
                                    profile.blockedUids.contains(
                                      currentUser.uid,
                                    )
                                    ? null
                                    : () => onOpenMessage(uid),
                                icon: const Icon(Icons.chat_bubble_outline),
                                label: const Text('Message'),
                              ),
                              IconButton(
                                tooltip: 'Profile controls',
                                onPressed: () =>
                                    _showProfileControls(context, profile),
                                icon: const Icon(Icons.more_horiz_rounded),
                              ),
                            ],
                          ),
                      ],
                    ),
                  ),
                ),
                if (postsSnapshot.hasError)
                  const _SmallEmpty(
                    text: 'Could not load this profile’s activity.',
                  )
                else if (postsSnapshot.connectionState ==
                        ConnectionState.waiting &&
                    allPosts.isEmpty)
                  const Padding(
                    padding: EdgeInsets.all(26),
                    child: Center(child: CircularProgressIndicator()),
                  )
                else
                  _ProfileActivity(
                    uid: uid,
                    authoredPosts: posts,
                    visiblePosts: allPosts,
                    user: currentUser,
                    repository: repository,
                    onOpenProfile: onOpenProfile,
                  ),
              ],
            );
          },
        );
      },
    );
  }
}

class ActivityScreen extends StatefulWidget {
  const ActivityScreen({
    required this.user,
    required this.repository,
    required this.onOpenProfile,
    this.embedded = false,
    super.key,
  });

  final User user;
  final ChatLedgerRepository repository;
  final OpenProfile onOpenProfile;
  final bool embedded;

  @override
  State<ActivityScreen> createState() => _ActivityScreenState();
}

class _ActivityScreenState extends State<ActivityScreen>
    with SingleTickerProviderStateMixin {
  late final TabController _tabController;
  int _lastHandledTabIndex = -1;

  @override
  void initState() {
    super.initState();
    _tabController = TabController(length: 6, vsync: this)
      ..addListener(_markVisibleNotifications);
    _markVisibleNotifications();
  }

  @override
  void dispose() {
    _tabController
      ..removeListener(_markVisibleNotifications)
      ..dispose();
    super.dispose();
  }

  void _markVisibleNotifications() {
    if (_tabController.index == _lastHandledTabIndex) return;
    _lastHandledTabIndex = _tabController.index;
    final selectedTab = _tabController.index;
    if (selectedTab == 1) return;
    final categoryTypes = switch (selectedTab) {
      0 => const {'followRequest'},
      3 => const {'mention'},
      4 => const {'follow'},
      5 => const {'repost'},
      _ => null,
    };
    if (selectedTab == 0) {
      widget.repository
          .watchFollowRequests(widget.user.uid)
          .first
          .then((requests) {
            final ids = requests
                .where((request) => !request.read)
                .map((request) => request.uid)
                .toList();
            return widget.repository.markFollowRequestsRead(
              uid: widget.user.uid,
              requesterUids: ids,
            );
          })
          .catchError((Object error) {
            if (mounted) {
              _showSnack(context, 'Could not load follow requests: $error');
            }
          });
    }
    widget.repository
        .watchNotifications(widget.user.uid)
        .first
        .then((items) {
          final ids = <String>[];
          for (final item in items) {
            if (item['read'] == true ||
                (categoryTypes != null &&
                    !categoryTypes.contains(item['type'])) ||
                (selectedTab == 2 &&
                    {
                      'followRequest',
                      'mention',
                      'follow',
                      'repost',
                    }.contains(item['type']))) {
              continue;
            }
            final id = item['id']?.toString() ?? '';
            if (id.isNotEmpty) ids.add(id);
          }
          widget.repository
              .markNotificationsRead(uid: widget.user.uid, notificationIds: ids)
              .catchError((Object error) {
                if (mounted) {
                  _showSnack(
                    context,
                    'Could not mark notifications read: $error',
                  );
                }
              });
        })
        .catchError((Object error) {
          if (mounted) {
            _showSnack(context, 'Could not load notifications: $error');
          }
        });
  }

  @override
  Widget build(BuildContext context) {
    return StreamBuilder<List<Map<String, dynamic>>>(
      stream: widget.repository.watchNotifications(widget.user.uid),
      builder: (context, notificationSnapshot) {
        final unreadTypes = (notificationSnapshot.data ?? const [])
            .where((item) => item['read'] != true)
            .map((item) => item['type']?.toString() ?? '')
            .toSet();
        return StreamBuilder<List<ChatFollowRequest>>(
          stream: widget.repository.watchFollowRequests(widget.user.uid),
          builder: (context, requestSnapshot) {
            final hasRequests =
                requestSnapshot.data?.any((request) => !request.read) ?? false;
            final unreadByTab = [
              hasRequests || unreadTypes.contains('followRequest'),
              false,
              unreadTypes.any(
                (type) => !{
                  'followRequest',
                  'mention',
                  'follow',
                  'repost',
                }.contains(type),
              ),
              unreadTypes.contains('mention'),
              unreadTypes.contains('follow'),
              unreadTypes.contains('repost'),
            ];
            const labels = [
              'Requests',
              'Suggestions',
              'Notifications',
              'Mentions',
              'Following',
              'Reposts',
            ];
            final tabBar = TabBar(
              controller: _tabController,
              isScrollable: true,
              tabs: List.generate(labels.length, (index) {
                return Tab(
                  child: Row(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      Text(labels[index]),
                      if (unreadByTab[index]) ...[
                        const SizedBox(width: 6),
                        Container(
                          width: 7,
                          height: 7,
                          decoration: BoxDecoration(
                            color: Theme.of(context).colorScheme.error,
                            shape: BoxShape.circle,
                          ),
                        ),
                      ],
                    ],
                  ),
                );
              }),
            );
            final tabView = TabBarView(
              controller: _tabController,
              children: [
                _FollowRequestsList(
                  user: widget.user,
                  repository: widget.repository,
                  onOpenProfile: widget.onOpenProfile,
                  requests: requestSnapshot.data,
                  error: requestSnapshot.error,
                  loading:
                      requestSnapshot.connectionState ==
                          ConnectionState.waiting &&
                      !requestSnapshot.hasData,
                ),
                _PeopleList(
                  user: widget.user,
                  repository: widget.repository,
                  onOpenProfile: widget.onOpenProfile,
                  suggestions: true,
                ),
                _NotificationsList(
                  user: widget.user,
                  repository: widget.repository,
                ),
                _MentionsList(
                  user: widget.user,
                  repository: widget.repository,
                  onOpenProfile: widget.onOpenProfile,
                ),
                _PeopleList(
                  user: widget.user,
                  repository: widget.repository,
                  onOpenProfile: widget.onOpenProfile,
                  suggestions: false,
                ),
                _RepostsList(
                  user: widget.user,
                  repository: widget.repository,
                  onOpenProfile: widget.onOpenProfile,
                ),
              ],
            );
            if (widget.embedded) {
              return Column(
                children: [
                  tabBar,
                  Expanded(child: tabView),
                ],
              );
            }
            return Scaffold(
              appBar: AppBar(title: const Text('Activity'), bottom: tabBar),
              body: ResponsiveContent(maxWidth: 900, child: tabView),
            );
          },
        );
      },
    );
  }
}

class MessagesScreen extends StatefulWidget {
  const MessagesScreen({
    required this.user,
    required this.repository,
    required this.onOpenProfile,
    required this.onOpenMessage,
    super.key,
  });

  final User user;
  final ChatLedgerRepository repository;
  final OpenProfile onOpenProfile;
  final OpenProfile onOpenMessage;

  @override
  State<MessagesScreen> createState() => _MessagesScreenState();
}

class _MessagesScreenState extends State<MessagesScreen> {
  String _filter = 'All';

  void _startConversation() {
    showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      useSafeArea: true,
      showDragHandle: true,
      builder: (sheetContext) => ResponsiveContent(
        maxWidth: 620,
        child: _NewMessageSheet(
          currentUid: widget.user.uid,
          repository: widget.repository,
          onSelect: (profile) {
            Navigator.of(sheetContext).pop();
            widget.onOpenMessage(profile.uid);
          },
        ),
      ),
    );
  }

  ChatProfile _otherProfile(ChatConversation conversation) {
    final uid = conversation.otherUid(widget.user.uid);
    return ChatProfile(
      uid: uid,
      displayName: conversation.participantNames[uid] ?? 'Member',
      photoURL: conversation.participantPhotos[uid] ?? '',
    );
  }

  void _openConversation(ChatConversation conversation) {
    final profile = _otherProfile(conversation);
    Navigator.of(context).push(
      MaterialPageRoute<void>(
        builder: (_) => MessageThreadScreen(
          user: widget.user,
          otherUser: profile,
          conversationId: conversation.id,
          repository: widget.repository,
          onOpenProfile: widget.onOpenProfile,
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    return Column(
      children: [
        Padding(
          padding: const EdgeInsets.fromLTRB(18, 12, 12, 6),
          child: Row(
            children: [
              Expanded(
                child: Text(
                  'Messages',
                  style: Theme.of(context).textTheme.headlineSmall
                      ?.copyWith(fontWeight: FontWeight.w800),
                ),
              ),
              IconButton.filledTonal(
                tooltip: 'New message',
                onPressed: _startConversation,
                icon: const Icon(Icons.edit_square),
              ),
            ],
          ),
        ),
        SingleChildScrollView(
          scrollDirection: Axis.horizontal,
          padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 6),
          child: Row(
            children: [
              for (final filter in const [
                'All',
                'Unread',
                'Read',
                'Unanswered',
                'Requests',
              ])
                Padding(
                  padding: const EdgeInsets.only(right: 8),
                  child: ChoiceChip(
                    label: Text(filter),
                    selected: _filter == filter,
                    onSelected: (_) => setState(() => _filter = filter),
                  ),
                ),
            ],
          ),
        ),
        Expanded(
          child: StreamBuilder<ChatProfile>(
            stream: widget.repository.watchProfile(widget.user.uid),
            builder: (context, controlsSnapshot) {
              return StreamBuilder<List<ChatConversation>>(
                stream: widget.repository.watchConversations(widget.user.uid),
                builder: (context, conversationsSnapshot) {
                  if (conversationsSnapshot.hasError) {
                    return const _ErrorState(
                      title: 'Messages couldn’t load',
                      message: 'Check your connection and try again.',
                    );
                  }
                  if (!conversationsSnapshot.hasData) {
                    return const _LoadingState();
                  }
                  final restricted =
                      controlsSnapshot.data?.restrictedUids ?? const <String>[];
                  final blocked =
                      controlsSnapshot.data?.blockedUids ?? const <String>[];
                  final conversations = conversationsSnapshot.data!.where((
                    conversation,
                  ) {
                    final unread =
                        conversation.unreadCount(widget.user.uid) > 0;
                    final otherUid = conversation.otherUid(widget.user.uid);
                    if (blocked.contains(otherUid)) return false;
                    final isRequest = restricted.contains(otherUid);
                    if (_filter == 'Requests') return isRequest;
                    if (isRequest) return false;
                    switch (_filter) {
                      case 'Unread':
                        return unread;
                      case 'Read':
                        return !unread;
                      case 'Unanswered':
                        return conversation.lastMessageAtMs > 0 &&
                            conversation.lastSenderUid != widget.user.uid;
                      default:
                        return true;
                    }
                  }).toList();
                  if (conversations.isEmpty) {
                    return _EmptyState(
                      icon: Icons.forum_outlined,
                      title: _filter == 'All'
                          ? 'Your inbox is empty'
                          : 'No $_filter conversations',
                      message: _filter == 'All'
                          ? 'Start a private conversation with someone in the community.'
                          : 'Conversations matching this filter will appear here.',
                    );
                  }
                  return ListView.separated(
                    padding: const EdgeInsets.fromLTRB(12, 8, 12, 24),
                    itemCount: conversations.length,
                    separatorBuilder: (_, _) => const SizedBox(height: 8),
                    itemBuilder: (context, index) {
                      final conversation = conversations[index];
                      final profile = _otherProfile(conversation);
                      final unread = conversation.unreadCount(widget.user.uid);
                      return Card(
                        child: ListTile(
                          contentPadding: const EdgeInsets.symmetric(
                            horizontal: 14,
                            vertical: 6,
                          ),
                          leading: InkWell(
                            onTap: () => widget.onOpenProfile(profile.uid),
                            child: UserAvatar(
                              name: profile.displayName,
                              photoURL: profile.photoURL,
                              radius: 25,
                            ),
                          ),
                          title: Text(
                            profile.displayName.isEmpty
                                ? 'Member'
                                : profile.displayName,
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: TextStyle(
                              fontWeight: unread > 0
                                  ? FontWeight.w800
                                  : FontWeight.w600,
                            ),
                          ),
                          subtitle: Text(
                            conversation.lastMessageText.isEmpty
                                ? 'Start a conversation'
                                : '${conversation.lastSenderUid == widget.user.uid ? 'You: ' : ''}${conversation.lastMessageText}',
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                          ),
                          trailing: Column(
                            mainAxisAlignment: MainAxisAlignment.center,
                            crossAxisAlignment: CrossAxisAlignment.end,
                            children: [
                              if (conversation.lastMessageAtMs > 0)
                                Text(
                                  _messageTime(conversation.lastMessageAtMs),
                                  style: Theme.of(context).textTheme.labelSmall,
                                ),
                              const SizedBox(height: 5),
                              if (unread > 0)
                                CircleAvatar(
                                  radius: 11,
                                  backgroundColor: Theme.of(context)
                                      .colorScheme
                                      .primary,
                                  child: Text(
                                    '$unread',
                                    style: TextStyle(
                                      color: Theme.of(context)
                                          .colorScheme
                                          .onPrimary,
                                      fontSize: 11,
                                    ),
                                  ),
                                ),
                            ],
                          ),
                          onTap: () => _openConversation(conversation),
                        ),
                      );
                    },
                  );
                },
              );
            },
          ),
        ),
      ],
    );
  }
}

class _NewMessageSheet extends StatefulWidget {
  const _NewMessageSheet({
    required this.currentUid,
    required this.repository,
    required this.onSelect,
  });

  final String currentUid;
  final ChatLedgerRepository repository;
  final ValueChanged<ChatProfile> onSelect;

  @override
  State<_NewMessageSheet> createState() => _NewMessageSheetState();
}

class _NewMessageSheetState extends State<_NewMessageSheet> {
  String _query = '';

  @override
  Widget build(BuildContext context) {
    return SizedBox(
      height: MediaQuery.sizeOf(context).height * .72,
      child: Column(
        children: [
          Padding(
            padding: const EdgeInsets.fromLTRB(18, 2, 18, 12),
            child: TextField(
              autofocus: true,
              onChanged: (value) => setState(() => _query = value.trim()),
              decoration: const InputDecoration(
                prefixIcon: Icon(Icons.search),
                hintText: 'Search people',
                border: OutlineInputBorder(),
              ),
            ),
          ),
          Expanded(
            child: StreamBuilder<List<ChatProfile>>(
              stream: widget.repository.watchProfiles(),
              builder: (context, snapshot) {
                if (snapshot.hasError) {
                  return const _ErrorState(
                    title: 'People couldn’t load',
                    message: 'Check your connection and try again.',
                  );
                }
                if (!snapshot.hasData) return const _LoadingState();
                final query = _query.toLowerCase();
                final profiles = snapshot.data!
                    .where(
                      (profile) =>
                          profile.uid != widget.currentUid &&
                          (query.isEmpty ||
                              profile.displayName.toLowerCase().contains(
                                query,
                              ) ||
                              profile.username.toLowerCase().contains(query)),
                    )
                    .toList();
                if (profiles.isEmpty) {
                  return const _EmptyState(
                    icon: Icons.person_search_outlined,
                    title: 'No people found',
                    message: 'Try another name or username.',
                  );
                }
                return ListView.builder(
                  itemCount: profiles.length,
                  itemBuilder: (context, index) {
                    final profile = profiles[index];
                    return ListTile(
                      leading: UserAvatar(
                        name: profile.displayName,
                        photoURL: profile.photoURL,
                      ),
                      title: Text(profile.displayName),
                      subtitle: profile.username.isEmpty
                          ? null
                          : Text('@${profile.username}'),
                      onTap: () => widget.onSelect(profile),
                    );
                  },
                );
              },
            ),
          ),
        ],
      ),
    );
  }
}

class MessageThreadScreen extends StatefulWidget {
  const MessageThreadScreen({
    required this.user,
    required this.otherUser,
    required this.conversationId,
    required this.repository,
    required this.onOpenProfile,
    super.key,
  });

  final User user;
  final ChatProfile otherUser;
  final String conversationId;
  final ChatLedgerRepository repository;
  final OpenProfile onOpenProfile;

  @override
  State<MessageThreadScreen> createState() => _MessageThreadScreenState();
}

class _MessageThreadScreenState extends State<MessageThreadScreen> {
  final TextEditingController _controller = TextEditingController();
  int _lastReadMessageCount = -1;
  bool _sending = false;

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  Future<void> _send() async {
    if (_sending || _controller.text.trim().isEmpty) return;
    final text = _controller.text;
    setState(() => _sending = true);
    try {
      await widget.repository.sendMessage(
        conversationId: widget.conversationId,
        senderUid: widget.user.uid,
        senderName: widget.user.displayName ?? 'Member',
        senderPhoto: widget.user.photoURL ?? '',
        text: text,
      );
      _controller.clear();
    } catch (_) {
      if (mounted) _showSnack(context, 'Could not send this message.');
    } finally {
      if (mounted) setState(() => _sending = false);
    }
  }

  void _markReadWhenUpdated(int messageCount) {
    if (messageCount == _lastReadMessageCount) return;
    _lastReadMessageCount = messageCount;
    widget.repository
        .markConversationRead(
          conversationId: widget.conversationId,
          uid: widget.user.uid,
        )
        .catchError((Object error) {
          if (mounted) _showSnack(context, 'Could not update read status.');
        });
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        titleSpacing: 0,
        title: Row(
          children: [
            UserAvatar(
              name: widget.otherUser.displayName,
              photoURL: widget.otherUser.photoURL,
              radius: 19,
            ),
            const SizedBox(width: 10),
            Expanded(
              child: Text(
                widget.otherUser.displayName.isEmpty
                    ? 'Member'
                    : widget.otherUser.displayName,
              ),
            ),
          ],
        ),
        actions: [
          IconButton(
            tooltip: 'View profile',
            onPressed: () => widget.onOpenProfile(widget.otherUser.uid),
            icon: const Icon(Icons.person_outline),
          ),
        ],
      ),
      body: ResponsiveContent(
        maxWidth: 760,
        child: Column(
          children: [
            Expanded(
              child: StreamBuilder<List<ChatMessage>>(
                stream: widget.repository.watchMessages(widget.conversationId),
                builder: (context, snapshot) {
                  if (snapshot.hasError) {
                    return const _ErrorState(
                      title: 'Conversation couldn’t load',
                      message: 'Check your connection and try again.',
                    );
                  }
                  if (!snapshot.hasData) return const _LoadingState();
                  final messages = snapshot.data!.reversed.toList();
                  WidgetsBinding.instance.addPostFrameCallback(
                    (_) => _markReadWhenUpdated(messages.length),
                  );
                  if (messages.isEmpty) {
                    return const _EmptyState(
                      icon: Icons.chat_bubble_outline,
                      title: 'Start a conversation',
                      message: 'Messages are private between the two of you.',
                    );
                  }
                  return ListView.builder(
                    reverse: true,
                    padding: const EdgeInsets.all(14),
                    itemCount: messages.length,
                    itemBuilder: (context, index) {
                      final message = messages[index];
                      final mine = message.senderUid == widget.user.uid;
                      final colors = Theme.of(context).colorScheme;
                      return Align(
                        alignment: mine
                            ? Alignment.centerRight
                            : Alignment.centerLeft,
                        child: AnimatedContainer(
                          duration: const Duration(milliseconds: 180),
                          curve: Curves.easeOutCubic,
                          constraints: BoxConstraints(
                            maxWidth: (MediaQuery.sizeOf(context).width * .76)
                                .clamp(240.0, 560.0)
                                .toDouble(),
                          ),
                          margin: const EdgeInsets.only(bottom: 8),
                          padding: const EdgeInsets.symmetric(
                            horizontal: 14,
                            vertical: 10,
                          ),
                          decoration: BoxDecoration(
                            color: mine
                                ? colors.primaryContainer
                                : colors.surfaceContainerHigh,
                            borderRadius: BorderRadius.only(
                              topLeft: const Radius.circular(19),
                              topRight: const Radius.circular(19),
                              bottomLeft: Radius.circular(mine ? 19 : 6),
                              bottomRight: Radius.circular(mine ? 6 : 19),
                            ),
                          ),
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.end,
                            children: [
                              Text(message.text),
                              const SizedBox(height: 3),
                              Text(
                                _messageTime(message.createdAtMs),
                                style: Theme.of(context).textTheme.labelSmall,
                              ),
                            ],
                          ),
                        ),
                      );
                    },
                  );
                },
              ),
            ),
            SafeArea(
              top: false,
              child: Padding(
                padding: const EdgeInsets.fromLTRB(12, 8, 12, 10),
                child: Row(
                  children: [
                    Expanded(
                      child: TextField(
                        controller: _controller,
                        minLines: 1,
                        maxLines: 5,
                        maxLength: 2000,
                        decoration: const InputDecoration(
                          hintText: 'Write a message',
                          counterText: '',
                          border: OutlineInputBorder(
                            borderRadius: BorderRadius.all(Radius.circular(24)),
                          ),
                          contentPadding: EdgeInsets.symmetric(
                            horizontal: 16,
                            vertical: 11,
                          ),
                        ),
                        onSubmitted: (_) => _send(),
                      ),
                    ),
                    const SizedBox(width: 8),
                    IconButton.filled(
                      onPressed: _sending ? null : _send,
                      icon: _sending
                          ? const SizedBox(
                              width: 18,
                              height: 18,
                              child: CircularProgressIndicator(strokeWidth: 2),
                            )
                          : const Icon(Icons.send_rounded),
                    ),
                  ],
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}

String _messageTime(int timestamp) {
  if (timestamp <= 0) return '';
  final date = DateTime.fromMillisecondsSinceEpoch(timestamp);
  final now = DateTime.now();
  final sameDay =
      date.year == now.year && date.month == now.month && date.day == now.day;
  final hour = date.hour % 12 == 0 ? 12 : date.hour % 12;
  final minute = date.minute.toString().padLeft(2, '0');
  return sameDay ? '$hour:$minute' : '${date.month}/${date.day}';
}

class _FollowRequestsList extends StatefulWidget {
  const _FollowRequestsList({
    required this.user,
    required this.repository,
    required this.onOpenProfile,
    required this.requests,
    this.error,
    required this.loading,
  });

  final User user;
  final ChatLedgerRepository repository;
  final OpenProfile onOpenProfile;
  final List<ChatFollowRequest>? requests;
  final Object? error;
  final bool loading;

  @override
  State<_FollowRequestsList> createState() => _FollowRequestsListState();
}

class _FollowRequestsListState extends State<_FollowRequestsList> {
  final Set<String> _pendingUids = {};
  final Set<String> _dismissedUids = {};

  @override
  void didUpdateWidget(covariant _FollowRequestsList oldWidget) {
    super.didUpdateWidget(oldWidget);
    final visibleIds = widget.requests?.map((request) => request.uid).toSet();
    if (visibleIds != null) {
      _dismissedUids.removeWhere((uid) => !visibleIds.contains(uid));
    }
  }

  Future<void> _respond(
    ChatFollowRequest request, {
    required bool accept,
  }) async {
    if (!_pendingUids.add(request.uid)) return;
    setState(() {});
    try {
      if (accept) {
        final result = await widget.repository.approveFollowRequest(
          targetUid: widget.user.uid,
          requesterUid: request.uid,
          targetName: widget.user.displayName ?? 'Member',
          targetPhoto: widget.user.photoURL ?? '',
        );
        if (result.notificationError != null && mounted) {
          _showSnack(
            context,
            'Request accepted, but its notification failed (${result.notificationError}).',
          );
        }
      } else {
        await widget.repository.rejectFollowRequest(
          targetUid: widget.user.uid,
          requesterUid: request.uid,
        );
      }
      _dismissedUids.add(request.uid);
      if (mounted) setState(() {});
    } catch (error) {
      if (mounted) {
        _showSnack(
          context,
          'Could not ${accept ? 'approve' : 'decline'} this request: $error',
        );
      }
    } finally {
      _pendingUids.remove(request.uid);
      if (mounted) setState(() {});
    }
  }

  @override
  Widget build(BuildContext context) {
    if (widget.error != null) {
      return const _ErrorState(
        title: 'Follow requests could not load',
        message: 'Check your connection and try again.',
      );
    }
    if (widget.loading || widget.requests == null) return const _LoadingState();
    final requests = widget.requests!
        .where((request) => !_dismissedUids.contains(request.uid))
        .toList();
    if (requests.isEmpty) {
      return const _EmptyState(
        icon: Icons.person_add_alt_1_outlined,
        title: 'You’re all caught up',
        message: 'When someone asks to follow your private profile, their request will appear here.',
      );
    }
    return ListView(
      children: requests.map((request) {
        final pending = _pendingUids.contains(request.uid);
        return ListTile(
          leading: UserAvatar(
            name: request.displayName,
            photoURL: request.photoURL,
            radius: 22,
          ),
          title: Text(request.displayName),
          subtitle: Text(pending ? 'Updating request…' : 'Wants to follow you'),
          onTap: () => widget.onOpenProfile(request.uid),
          trailing: Wrap(
            spacing: 4,
            children: [
              IconButton(
                tooltip: 'Decline request',
                onPressed: pending
                    ? null
                    : () => _respond(request, accept: false),
                icon: pending
                    ? const SizedBox(
                        width: 18,
                        height: 18,
                        child: CircularProgressIndicator(strokeWidth: 2),
                      )
                    : const Icon(Icons.close_rounded),
              ),
              IconButton(
                tooltip: 'Approve request',
                onPressed: pending
                    ? null
                    : () => _respond(request, accept: true),
                icon: const Icon(Icons.check_rounded),
              ),
            ],
          ),
        );
      }).toList(),
    );
  }
}

class _PeopleList extends StatelessWidget {
  const _PeopleList({
    required this.user,
    required this.repository,
    required this.onOpenProfile,
    required this.suggestions,
  });

  final User user;
  final ChatLedgerRepository repository;
  final OpenProfile onOpenProfile;
  final bool suggestions;

  @override
  Widget build(BuildContext context) {
    return StreamBuilder<ChatProfile>(
      stream: repository.watchProfile(user.uid),
      builder: (context, ownSnapshot) {
        final own = ownSnapshot.data;
        if (ownSnapshot.hasError) {
          return const _ErrorState(
            title: 'People could not load',
            message: 'Check your connection and try again.',
          );
        }
        if (own == null) return const _LoadingState();
        return StreamBuilder<List<ChatProfile>>(
          stream: repository.watchProfiles(),
          builder: (context, profilesSnapshot) {
            if (profilesSnapshot.hasError) {
              return const _ErrorState(
                title: 'People could not load',
                message: 'Check your connection and try again.',
              );
            }
            if (!profilesSnapshot.hasData) return const _LoadingState();
            final profiles = profilesSnapshot.data!
                .where(
                  (profile) => suggestions
                      ? profile.uid != user.uid &&
                            !own.following.contains(profile.uid)
                      : own.following.contains(profile.uid),
                )
                .toList();
            if (profiles.isEmpty) {
              return _EmptyState(
                icon: suggestions
                    ? Icons.person_search_outlined
                    : Icons.people_outline_rounded,
                title: suggestions
                    ? 'No suggestions yet'
                    : 'Not following anyone',
                message: suggestions
                    ? 'New people to follow will appear here.'
                    : 'People you follow will appear here.',
              );
            }
            return ListView(
              children: profiles
                  .map(
                    (profile) => _PersonTile(
                      profile: profile,
                      onTap: () => onOpenProfile(profile.uid),
                    ),
                  )
                  .toList(),
            );
          },
        );
      },
    );
  }
}

class _MentionsList extends StatelessWidget {
  const _MentionsList({
    required this.user,
    required this.repository,
    required this.onOpenProfile,
  });

  final User user;
  final ChatLedgerRepository repository;
  final OpenProfile onOpenProfile;

  @override
  Widget build(BuildContext context) {
    return StreamBuilder<List<Map<String, dynamic>>>(
      stream: repository.watchNotifications(user.uid),
      builder: (context, snapshot) {
        if (snapshot.hasError) {
          return const _ErrorState(
            title: 'Mentions could not load',
            message: 'Check your connection and try again.',
          );
        }
        if (!snapshot.hasData) return const _LoadingState();
        final mentions = snapshot.data!
            .where((item) => item['type'] == 'mention')
            .toList();
        if (mentions.isEmpty) {
          return const _EmptyState(
            icon: Icons.alternate_email_rounded,
            title: 'No mentions yet',
            message: 'When someone mentions you, it will appear here.',
          );
        }
        return ListView(
          children: mentions.map((item) {
            final id = item['id']?.toString() ?? '';
            final actorUid = item['actorUid']?.toString() ?? '';
            return ListTile(
              leading: UserAvatar(
                name: item['actorName']?.toString() ?? 'Member',
                photoURL: item['actorPhoto']?.toString(),
                radius: 22,
              ),
              title: Text(
                '${item['actorName'] ?? 'Someone'} ${item['text'] ?? 'mentioned you'}',
              ),
              onTap: () {
                if (id.isNotEmpty) {
                  repository.markNotificationRead(
                    uid: user.uid,
                    notificationId: id,
                  );
                }
                if (actorUid.isNotEmpty) onOpenProfile(actorUid);
              },
            );
          }).toList(),
        );
      },
    );
  }
}

class _NotificationsList extends StatelessWidget {
  const _NotificationsList({required this.user, required this.repository});

  final User user;
  final ChatLedgerRepository repository;

  @override
  Widget build(BuildContext context) {
    return StreamBuilder<List<Map<String, dynamic>>>(
      stream: repository.watchNotifications(user.uid),
      builder: (context, snapshot) {
        if (snapshot.hasError) {
          return const _ErrorState(
            title: 'Notifications could not load',
            message: 'Check your connection and try again.',
          );
        }
        if (!snapshot.hasData) return const _LoadingState();
        if (snapshot.data!.isEmpty) {
          return const _EmptyState(
            icon: Icons.notifications_none_rounded,
            title: 'No notifications yet',
            message: 'Follow, reply, and mention activity will appear here.',
          );
        }
        return ListView(
          children: snapshot.data!.map((item) {
            final id = item['id']?.toString() ?? '';
            return ListTile(
              leading: UserAvatar(
                name: item['actorName']?.toString() ?? 'Member',
                photoURL: item['actorPhoto']?.toString(),
                radius: 22,
              ),
              title: Text(
                '${item['actorName'] ?? 'Someone'} ${item['text'] ?? 'interacted with you'}',
              ),
              trailing: item['read'] == true
                  ? null
                  : const Icon(Icons.circle, size: 9, color: Colors.blue),
              onTap: id.isEmpty
                  ? null
                  : () => repository.markNotificationRead(
                      uid: user.uid,
                      notificationId: id,
                    ),
            );
          }).toList(),
        );
      },
    );
  }
}

class _RepostsList extends StatelessWidget {
  const _RepostsList({
    required this.user,
    required this.repository,
    required this.onOpenProfile,
  });

  final User user;
  final ChatLedgerRepository repository;
  final OpenProfile onOpenProfile;

  @override
  Widget build(BuildContext context) {
    return StreamBuilder<List<ChatPost>>(
      stream: repository.watchAllPosts(user.uid),
      builder: (context, snapshot) {
        if (snapshot.hasError) {
          return const _ErrorState(
            title: 'Reposts could not load',
            message: 'Check your connection and try again.',
          );
        }
        if (!snapshot.hasData) return const _LoadingState();
        final posts = snapshot.data!
            .where(
              (post) =>
                  post.reposts.contains(user.uid) &&
                  !post.archivedBy.contains(post.authorUid),
            )
            .toList();
        if (posts.isEmpty) {
          return const _EmptyState(
            icon: Icons.repeat_rounded,
            title: 'No reposts yet',
            message: 'Threads you repost will show up here.',
          );
        }
        return ListView.separated(
          padding: const EdgeInsets.all(14),
          itemCount: posts.length,
          separatorBuilder: (_, _) => const SizedBox(height: 10),
          itemBuilder: (context, index) => PostCard(
            post: posts[index],
            user: user,
            repository: repository,
            onOpenProfile: onOpenProfile,
            communityId: posts[index].communityId,
          ),
        );
      },
    );
  }
}

class ProfileSettingsScreen extends StatelessWidget {
  const ProfileSettingsScreen({
    required this.user,
    required this.repository,
    required this.onOpenProfile,
    required this.darkMode,
    required this.onToggleTheme,
    super.key,
  });

  final User user;
  final ChatLedgerRepository repository;
  final OpenProfile onOpenProfile;
  final bool darkMode;
  final VoidCallback onToggleTheme;

  void _openPostList(
    BuildContext context, {
    bool liked = false,
    bool archive = false,
  }) {
    Navigator.of(context).push(
      MaterialPageRoute<void>(
        builder: (_) => SavedScreen(
          user: user,
          repository: repository,
          onOpenProfile: onOpenProfile,
          likedOnly: liked,
          archivedOnly: archive,
        ),
      ),
    );
  }

  Future<void> _editStatus(BuildContext context, String currentStatus) async {
    final controller = TextEditingController(text: currentStatus);
    final status = await showDialog<String>(
      context: context,
      builder: (context) => AlertDialog(
        title: const Text('Set your status'),
        content: TextField(
          controller: controller,
          autofocus: true,
          textCapitalization: TextCapitalization.sentences,
          maxLength: 80,
          minLines: 1,
          maxLines: 2,
          decoration: const InputDecoration(
            hintText: 'What’s happening?',
            helperText: 'A short line shown on your profile.',
            prefixIcon: Icon(Icons.short_text_rounded),
          ),
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(context),
            child: const Text('Cancel'),
          ),
          FilledButton(
            onPressed: () => Navigator.pop(context, controller.text.trim()),
            child: const Text('Save status'),
          ),
        ],
      ),
    );
    controller.dispose();
    if (status == null) return;
    try {
      await repository.setProfileStatus(uid: user.uid, status: status);
    } catch (_) {
      if (context.mounted) _showSnack(context, 'Could not update your status.');
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Settings')),
      body: StreamBuilder<ChatProfile>(
        stream: repository.watchProfile(user.uid),
        builder: (context, snapshot) {
          if (snapshot.hasError) {
            return const _ErrorState(
              title: 'Settings could not load',
              message: 'Check your connection and try again.',
            );
          }
          if (!snapshot.hasData) return const _LoadingState();
          final profile = snapshot.data!;
          return ResponsiveContent(
            maxWidth: 760,
            child: ListView(
              children: [
                const _SettingsHeading('Account'),
                ListTile(
                  leading: const Icon(Icons.person_add_alt_1_outlined),
                  title: const Text('Follow and invite'),
                  subtitle: const Text('People you follow and suggestions'),
                  onTap: () => Navigator.of(context).push(
                    MaterialPageRoute<void>(
                      builder: (_) => ActivityScreen(
                        user: user,
                        repository: repository,
                        onOpenProfile: onOpenProfile,
                      ),
                    ),
                  ),
                ),
                ListTile(
                  leading: const Icon(Icons.bookmark_border_rounded),
                  title: const Text('Saved'),
                  onTap: () => _openPostList(context),
                ),
                ListTile(
                  leading: const Icon(Icons.favorite_border_rounded),
                  title: const Text('Liked'),
                  onTap: () => _openPostList(context, liked: true),
                ),
                ListTile(
                  leading: const Icon(Icons.archive_outlined),
                  title: const Text('Archive'),
                  onTap: () => _openPostList(context, archive: true),
                ),
                ListTile(
                  leading: const Icon(Icons.badge_outlined),
                  title: const Text('Profile status'),
                  subtitle: Text(
                    profile.profileStatus.isEmpty
                        ? 'Not set'
                        : profile.profileStatus,
                  ),
                  onTap: () => _editStatus(context, profile.profileStatus),
                ),
                ListTile(
                  leading: const Icon(Icons.manage_accounts_outlined),
                  title: const Text('Profile and feed controls'),
                  subtitle: Text(
                    '${profile.mutedUids.length} muted · '
                    '${profile.blockedUids.length} blocked',
                  ),
                  onTap: () => Navigator.of(context).push(
                    MaterialPageRoute<void>(
                      builder: (_) => ProfileControlsScreen(
                        user: user,
                        repository: repository,
                      ),
                    ),
                  ),
                ),
                const _SettingsHeading('Privacy'),
                SwitchListTile(
                  secondary: const Icon(Icons.lock_outline_rounded),
                  title: const Text('Require follow approval'),
                  subtitle: const Text('New follows wait for your approval'),
                  value: profile.isPrivate,
                  onChanged: (value) async {
                    try {
                      await repository.setPrivateAccount(
                        uid: user.uid,
                        isPrivate: value,
                      );
                    } catch (_) {
                      if (context.mounted) {
                        _showSnack(
                          context,
                          'Could not update privacy settings.',
                        );
                      }
                    }
                  },
                ),
                const Divider(height: 24),
                const _SettingsHeading('Appearance'),
                SwitchListTile(
                  secondary: Icon(
                    darkMode
                        ? Icons.dark_mode_outlined
                        : Icons.light_mode_outlined,
                  ),
                  title: const Text('Dark mode'),
                  value: darkMode,
                  onChanged: (_) => onToggleTheme(),
                ),
                const Divider(height: 24),
                const _SettingsHeading('Notifications'),
                ListTile(
                  leading: const Icon(Icons.notifications_active_outlined),
                  title: const Text('Enable push notifications'),
                  subtitle: const Text(
                    'Receive new messages in your notification bar',
                  ),
                  onTap: () async {
                    try {
                      await PushNotificationService.instance.enable(
                        uid: user.uid,
                        repository: repository,
                      );
                      if (context.mounted) {
                        _showSnack(context, 'Push notifications enabled.');
                      }
                    } catch (error) {
                      if (context.mounted) {
                        _showSnack(
                          context,
                          'Could not enable push notifications: $error',
                        );
                      }
                    }
                  },
                ),
                ListTile(
                  leading: const Icon(Icons.notifications_off_outlined),
                  title: const Text('Turn off push on this device'),
                  onTap: () async {
                    try {
                      await PushNotificationService.instance.disable(
                        uid: user.uid,
                        repository: repository,
                      );
                      if (context.mounted) {
                        _showSnack(context, 'Push notifications turned off.');
                      }
                    } catch (error) {
                      if (context.mounted) {
                        _showSnack(
                          context,
                          'Could not turn off push notifications: $error',
                        );
                      }
                    }
                  },
                ),
                for (final item in const [
                  ('message', 'Messages'),
                  ('follow', 'New followers'),
                  ('followRequest', 'Follow requests'),
                  ('like', 'Likes'),
                  ('reply', 'Replies'),
                  ('mention', 'Mentions'),
                  ('repost', 'Reposts'),
                ])
                  SwitchListTile(
                    title: Text(item.$2),
                    value: profile.notificationPreferences[item.$1] != false,
                    onChanged: (value) async {
                      try {
                        await repository.setNotificationPreference(
                          uid: user.uid,
                          type: item.$1,
                          enabled: value,
                        );
                      } catch (_) {
                        if (context.mounted) {
                          _showSnack(
                            context,
                            'Could not update notification settings.',
                          );
                        }
                      }
                    },
                  ),
                const _SettingsHeading('About'),
                ListTile(
                  leading: const Icon(Icons.info_outline_rounded),
                  title: const Text('About ChatLedger'),
                  subtitle: const Text('What ChatLedger is and what it offers'),
                  onTap: () => Navigator.of(context).push(
                    MaterialPageRoute<void>(
                      builder: (_) => const AboutChatLedgerScreen(),
                    ),
                  ),
                ),
              ],
            ),
          );
        },
      ),
    );
  }
}

class ProfileControlsScreen extends StatelessWidget {
  const ProfileControlsScreen({
    required this.user,
    required this.repository,
    super.key,
  });

  final User user;
  final ChatLedgerRepository repository;

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Profile and feed controls')),
      body: StreamBuilder<ChatProfile>(
        stream: repository.watchProfile(user.uid),
        builder: (context, profileSnapshot) {
          if (profileSnapshot.hasError) {
            return const _ErrorState(
              title: 'Controls could not load',
              message: 'Check your connection and try again.',
            );
          }
          if (!profileSnapshot.hasData) return const _LoadingState();
          final profile = profileSnapshot.data!;
          return StreamBuilder<List<ChatProfile>>(
            stream: repository.watchProfiles(),
            builder: (context, usersSnapshot) {
              if (usersSnapshot.hasError) {
                return const _ErrorState(
                  title: 'People could not load',
                  message: 'Check your connection and try again.',
                );
              }
              final people = (usersSnapshot.data ?? const <ChatProfile>[])
                  .where((item) => item.uid != user.uid)
                  .toList();
              Widget userSection(
                String title,
                String field,
                List<String> selected,
                IconData icon,
              ) {
                return ExpansionTile(
                  leading: Icon(icon),
                  title: Text(title),
                  subtitle: Text('${selected.length} selected'),
                  children: [
                    for (final person in people)
                      SwitchListTile(
                        title: Text(
                          person.displayName.isEmpty
                              ? 'ChatLedger member'
                              : person.displayName,
                        ),
                        subtitle: person.username.isEmpty
                            ? null
                            : Text('@${person.username}'),
                        value: selected.contains(person.uid),
                        onChanged: (active) async {
                          try {
                            await repository.setProfileListMembership(
                              uid: user.uid,
                              field: field,
                              value: person.uid,
                              active: active,
                            );
                          } catch (error) {
                            if (context.mounted) {
                              _showSnack(
                                context,
                                'Could not update $title: $error',
                              );
                            }
                          }
                        },
                      ),
                  ],
                );
              }

              return ResponsiveContent(
                maxWidth: 760,
                child: ListView(
                  children: [
                    const Padding(
                      padding: EdgeInsets.all(16),
                      child: Text(
                        'Choose who appears in your feed and how interactions are handled.',
                      ),
                    ),
                    userSection(
                      'Muted users',
                      'mutedUids',
                      profile.mutedUids,
                      Icons.volume_off_outlined,
                    ),
                    userSection(
                      'Restricted users',
                      'restrictedUids',
                      profile.restrictedUids,
                      Icons.shield_outlined,
                    ),
                    userSection(
                      'Blocked users',
                      'blockedUids',
                      profile.blockedUids,
                      Icons.block_outlined,
                    ),
                    StreamBuilder<List<ChatCommunity>>(
                      stream: repository.watchCommunities(),
                      builder: (context, communitiesSnapshot) => ExpansionTile(
                        leading: const Icon(Icons.groups_outlined),
                        title: const Text('Muted communities'),
                        subtitle: Text(
                          '${profile.mutedCommunityIds.length} selected',
                        ),
                        children: [
                          for (final community
                              in communitiesSnapshot.data ??
                                  const <ChatCommunity>[])
                            SwitchListTile(
                              title: Text(community.name),
                              subtitle: Text(
                                community.isPrivate
                                    ? 'Private community'
                                    : 'Public community',
                              ),
                              value: profile.mutedCommunityIds.contains(
                                community.id,
                              ),
                              onChanged: (active) async {
                                try {
                                  await repository.setProfileListMembership(
                                    uid: user.uid,
                                    field: 'mutedCommunityIds',
                                    value: community.id,
                                    active: active,
                                  );
                                } catch (error) {
                                  if (context.mounted) {
                                    _showSnack(
                                      context,
                                      'Could not update muted communities: $error',
                                    );
                                  }
                                }
                              },
                            ),
                        ],
                      ),
                    ),
                  ],
                ),
              );
            },
          );
        },
      ),
    );
  }
}

class AboutChatLedgerScreen extends StatelessWidget {
  const AboutChatLedgerScreen({super.key});

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Scaffold(
      appBar: AppBar(title: const Text('About ChatLedger')),
      body: ResponsiveContent(
        maxWidth: 760,
        child: ListView(
          padding: const EdgeInsets.fromLTRB(18, 12, 18, 32),
          children: [
            Card(
              child: Padding(
                padding: const EdgeInsets.all(20),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Icon(
                      Icons.forum_outlined,
                      size: 34,
                      color: theme.colorScheme.primary,
                    ),
                    const SizedBox(height: 12),
                    Text(
                      'About ChatLedger',
                      style: theme.textTheme.headlineSmall?.copyWith(
                        fontWeight: FontWeight.w800,
                      ),
                    ),
                    const SizedBox(height: 8),
                    Text(
                      'A shared social space to exchange ideas, build communities, and keep up with people you care about.',
                      style: theme.textTheme.bodyLarge,
                    ),
                  ],
                ),
              ),
            ),
            const Padding(
              padding: EdgeInsets.fromLTRB(4, 22, 4, 10),
              child: Text(
                'WHAT YOU CAN DO',
                style: TextStyle(
                  fontSize: 12,
                  fontWeight: FontWeight.w800,
                  letterSpacing: 1.1,
                ),
              ),
            ),
            Card(
              child: Column(
                children: const [
                  ListTile(
                    leading: Icon(Icons.edit_note_rounded),
                    title: Text('Share and discuss'),
                    subtitle: Text(
                      'Publish formatted threads and polls, then like, reply, repost, save, or archive.',
                    ),
                  ),
                  Divider(height: 1),
                  ListTile(
                    leading: Icon(Icons.circle_outlined),
                    title: Text('Post stories'),
                    subtitle: Text(
                      'Share a quick update that expires after 24 hours.',
                    ),
                  ),
                  Divider(height: 1),
                  ListTile(
                    leading: Icon(Icons.people_outline_rounded),
                    title: Text('Find your people'),
                    subtitle: Text(
                      'Follow profiles, manage private follow requests, and mention members.',
                    ),
                  ),
                  Divider(height: 1),
                  ListTile(
                    leading: Icon(Icons.groups_outlined),
                    title: Text('Explore communities'),
                    subtitle: Text(
                      'Discover public communities and join private communities to see their posts.',
                    ),
                  ),
                  Divider(height: 1),
                  ListTile(
                    leading: Icon(Icons.chat_bubble_outline_rounded),
                    title: Text('Stay connected'),
                    subtitle: Text(
                      'Send direct messages and review requests, mentions, and other activity.',
                    ),
                  ),
                  Divider(height: 1),
                  ListTile(
                    leading: Icon(Icons.tune_rounded),
                    title: Text('Shape your experience'),
                    subtitle: Text(
                      'Use profile privacy, block, mute, restrict, appearance, and notification settings.',
                    ),
                  ),
                ],
              ),
            ),
            const SizedBox(height: 18),
            Container(
              padding: const EdgeInsets.all(16),
              decoration: BoxDecoration(
                color: theme.colorScheme.primaryContainer,
                borderRadius: BorderRadius.circular(18),
              ),
              child: Text(
                'One ChatLedger account works on Android and the website. Both clients use the same Firebase-backed profiles, posts, communities, and conversations, so your activity stays in sync.',
                style: theme.textTheme.bodyMedium?.copyWith(
                  color: theme.colorScheme.onPrimaryContainer,
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _SettingsHeading extends StatelessWidget {
  const _SettingsHeading(this.title);

  final String title;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.fromLTRB(18, 18, 18, 6),
      child: Text(
        title.toUpperCase(),
        style: Theme.of(context).textTheme.labelSmall?.copyWith(
          letterSpacing: 1.2,
          fontWeight: FontWeight.w800,
          color: Theme.of(context).colorScheme.primary,
        ),
      ),
    );
  }
}

class _ProfileMeta extends StatelessWidget {
  const _ProfileMeta({required this.icon, required this.label});

  final IconData icon;
  final String label;

  @override
  Widget build(BuildContext context) {
    return Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        Icon(icon, size: 15, color: Theme.of(context).colorScheme.primary),
        const SizedBox(width: 4),
        Text(label, style: Theme.of(context).textTheme.bodySmall),
      ],
    );
  }
}

class _ProfileActivity extends StatefulWidget {
  const _ProfileActivity({
    required this.uid,
    required this.authoredPosts,
    required this.visiblePosts,
    required this.user,
    required this.repository,
    required this.onOpenProfile,
  });

  final String uid;
  final List<ChatPost> authoredPosts;
  final List<ChatPost> visiblePosts;
  final User user;
  final ChatLedgerRepository repository;
  final OpenProfile onOpenProfile;

  @override
  State<_ProfileActivity> createState() => _ProfileActivityState();
}

class _ProfileActivityState extends State<_ProfileActivity> {
  int _selectedTab = 0;

  @override
  Widget build(BuildContext context) {
    final replies = [
      for (final post in widget.visiblePosts)
        for (final comment in post.comments.where(
          (comment) => comment.authorUid == widget.uid,
        ))
          (post, comment),
    ];
    final filteredPosts = switch (_selectedTab) {
      0 => widget.authoredPosts,
      2 => widget.authoredPosts.where((post) => post.media.isNotEmpty).toList(),
      3 =>
        widget.visiblePosts
            .where((post) => post.reposts.contains(widget.uid))
            .toList(),
      _ => const <ChatPost>[],
    };
    final labels = ['Posts', 'Replies', 'Media', 'Reposts'];
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        const SizedBox(height: 16),
        SingleChildScrollView(
          scrollDirection: Axis.horizontal,
          child: Row(
            children: [
              for (var index = 0; index < labels.length; index++)
                Padding(
                  padding: const EdgeInsets.only(right: 8),
                  child: ChoiceChip(
                    label: Text(labels[index]),
                    selected: _selectedTab == index,
                    onSelected: (_) => setState(() => _selectedTab = index),
                  ),
                ),
            ],
          ),
        ),
        const SizedBox(height: 8),
        if (_selectedTab == 1)
          if (replies.isEmpty)
            const _SmallEmpty(text: 'No replies here yet.')
          else
            ...replies.map(
              (reply) => Card(
                margin: const EdgeInsets.only(bottom: 10),
                child: ListTile(
                  leading: const Icon(Icons.reply_rounded),
                  title: Text(reply.$2.text),
                  subtitle: Text('Reply to ${reply.$1.authorName}'),
                  onTap: () => widget.onOpenProfile(reply.$1.authorUid),
                ),
              ),
            )
        else if (filteredPosts.isEmpty)
          _SmallEmpty(
            text: switch (_selectedTab) {
              2 => 'No media shared yet.',
              3 => 'No reposts yet.',
              _ => 'No posts here yet.',
            },
          )
        else
          ...filteredPosts.map(
            (post) => Padding(
              padding: const EdgeInsets.only(bottom: 12),
              child: PostCard(
                key: ValueKey('${post.id}-${post.authorUid}'),
                post: post,
                user: widget.user,
                repository: widget.repository,
                onOpenProfile: widget.onOpenProfile,
                communityId: post.communityId,
              ),
            ),
          ),
      ],
    );
  }
}

class _ProfileEditorSheet extends StatefulWidget {
  const _ProfileEditorSheet({
    required this.profile,
    required this.currentUser,
    required this.repository,
  });

  final ChatProfile profile;
  final User currentUser;
  final ChatLedgerRepository repository;

  @override
  State<_ProfileEditorSheet> createState() => _ProfileEditorSheetState();
}

class _ProfileEditorSheetState extends State<_ProfileEditorSheet> {
  late final _nameController = TextEditingController(
    text: widget.profile.displayName.isNotEmpty
        ? widget.profile.displayName
        : widget.currentUser.displayName ?? '',
  );
  late final _usernameController = TextEditingController(
    text: widget.profile.username,
  );
  late final _bioController = TextEditingController(text: widget.profile.bio);
  late final _websiteController = TextEditingController(
    text: widget.profile.website,
  );
  late final _locationController = TextEditingController(
    text: widget.profile.location,
  );
  bool _saving = false;

  @override
  void dispose() {
    _nameController.dispose();
    _usernameController.dispose();
    _bioController.dispose();
    _websiteController.dispose();
    _locationController.dispose();
    super.dispose();
  }

  Future<void> _save() async {
    final name = _nameController.text.trim();
    final username = _usernameController.text
        .trim()
        .replaceFirst(RegExp(r'^@'), '')
        .toLowerCase();
    if (name.isEmpty) {
      _showSnack(context, 'Enter a display name.');
      return;
    }
    if (username.isNotEmpty &&
        !RegExp(r'^[a-z0-9._]{3,24}$').hasMatch(username)) {
      _showSnack(
        context,
        'Username must be 3–24 letters, numbers, dots, or underscores.',
      );
      return;
    }
    var website = _websiteController.text.trim();
    if (website.isNotEmpty &&
        !website.startsWith('http://') &&
        !website.startsWith('https://')) {
      website = 'https://$website';
    }
    if (website.isNotEmpty && Uri.tryParse(website)?.hasAuthority != true) {
      _showSnack(context, 'Enter a valid website address.');
      return;
    }
    setState(() => _saving = true);
    try {
      if (username.isNotEmpty &&
          username != widget.profile.username &&
          !await widget.repository.isUsernameAvailable(
            username: username,
            uid: widget.currentUser.uid,
          )) {
        if (mounted) _showSnack(context, 'That username is already taken.');
        return;
      }
      final photoURL = widget.profile.photoURL.isNotEmpty
          ? widget.profile.photoURL
          : widget.currentUser.photoURL ?? '';
      final coverPhotoURL = widget.profile.coverPhotoURL;
      await widget.currentUser.updateDisplayName(name);
      await widget.repository.saveProfile(
        uid: widget.currentUser.uid,
        displayName: name,
        photoURL: photoURL,
        username: username,
        bio: _bioController.text.trim(),
        website: website,
        location: _locationController.text.trim(),
        coverPhotoURL: coverPhotoURL,
      );
      if (mounted) Navigator.pop(context);
    } on FirebaseException catch (error) {
      if (mounted) {
        _showSnack(context, 'Could not save your profile (${error.code}).');
      }
    } on Exception catch (error) {
      if (mounted) _showSnack(context, 'Could not save your profile: $error');
    } finally {
      if (mounted) setState(() => _saving = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: EdgeInsets.only(
        left: 20,
        right: 20,
        top: 8,
        bottom: MediaQuery.viewInsetsOf(context).bottom + 20,
      ),
      child: SingleChildScrollView(
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          mainAxisSize: MainAxisSize.min,
          children: [
            Text(
              'Edit profile',
              style: Theme.of(context).textTheme.titleLarge
                  ?.copyWith(fontWeight: FontWeight.w800),
            ),
            const SizedBox(height: 14),
            Wrap(
              spacing: 10,
              children: [
                OutlinedButton.icon(
                  onPressed: null,
                  icon: const Icon(Icons.account_circle_outlined),
                  label: const Text('Profile photo'),
                ),
                OutlinedButton.icon(
                  onPressed: null,
                  icon: const Icon(Icons.panorama_outlined),
                  label: const Text('Cover photo'),
                ),
              ],
            ),
            Padding(
              padding: const EdgeInsets.only(bottom: 8),
              child: Text(
                'Photo uploads need Firebase Storage. Name, username, bio, website, and location can still be updated.',
                style: Theme.of(context).textTheme.bodySmall,
              ),
            ),
            const SizedBox(height: 8),
            TextField(
              controller: _nameController,
              maxLength: 60,
              decoration: const InputDecoration(labelText: 'Display name'),
            ),
            TextField(
              controller: _usernameController,
              maxLength: 24,
              decoration: const InputDecoration(
                labelText: 'Username',
                prefixText: '@',
              ),
            ),
            TextField(
              controller: _bioController,
              maxLength: 160,
              minLines: 2,
              maxLines: 4,
              decoration: const InputDecoration(labelText: 'Bio'),
            ),
            TextField(
              controller: _websiteController,
              maxLength: 120,
              keyboardType: TextInputType.url,
              decoration: const InputDecoration(
                labelText: 'Website (https://...)',
              ),
            ),
            TextField(
              controller: _locationController,
              maxLength: 80,
              decoration: const InputDecoration(labelText: 'Location'),
            ),
            const SizedBox(height: 8),
            FilledButton(
              onPressed: _saving ? null : _save,
              child: _saving
                  ? const SizedBox(
                      height: 18,
                      width: 18,
                      child: CircularProgressIndicator(strokeWidth: 2),
                    )
                  : const Text('Save profile'),
            ),
          ],
        ),
      ),
    );
  }
}

class _ProfileListScreen extends StatelessWidget {
  const _ProfileListScreen({
    required this.title,
    required this.uids,
    required this.repository,
    required this.onOpenProfile,
  });

  final String title;
  final List<String> uids;
  final ChatLedgerRepository repository;
  final OpenProfile onOpenProfile;

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: Text(title)),
      body: StreamBuilder<List<ChatProfile>>(
        stream: repository.watchProfiles(),
        builder: (context, snapshot) {
          if (snapshot.hasError) {
            return const _ErrorState(
              title: 'People couldn’t load',
              message: 'Check your connection and try again.',
            );
          }
          if (!snapshot.hasData) return const _LoadingState();
          final profiles = snapshot.data!
              .where((profile) => uids.contains(profile.uid))
              .toList();
          if (profiles.isEmpty) {
            return const _EmptyState(
              icon: Icons.people_outline_rounded,
              title: 'No people to show',
              message: 'This list is empty for now.',
            );
          }
          return ResponsiveContent(
            maxWidth: 760,
            child: ListView.separated(
              padding: const EdgeInsets.all(16),
              itemCount: profiles.length,
              separatorBuilder: (_, _) => const SizedBox(height: 8),
              itemBuilder: (context, index) => _PersonTile(
                profile: profiles[index],
                onTap: () => onOpenProfile(profiles[index].uid),
              ),
            ),
          );
        },
      ),
    );
  }
}

class _PersonTile extends StatelessWidget {
  const _PersonTile({required this.profile, required this.onTap});

  final ChatProfile profile;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final name = profile.displayName.isEmpty
        ? 'ChatLedger member'
        : profile.displayName;
    return Card(
      child: ListTile(
        onTap: onTap,
        leading: UserAvatar(name: name, photoURL: profile.photoURL, radius: 21),
        title: Text(name, maxLines: 1, overflow: TextOverflow.ellipsis),
        subtitle: Text(
          '${profile.followers.length} followers',
          style: Theme.of(context).textTheme.bodySmall,
        ),
        trailing: const Icon(Icons.chevron_right_rounded),
      ),
    );
  }
}

class _CommunityCard extends StatelessWidget {
  const _CommunityCard({
    required this.community,
    required this.joined,
    required this.isAdmin,
    required this.canLeave,
    required this.onOpen,
    required this.onMembership,
  });

  final ChatCommunity community;
  final bool joined;
  final bool isAdmin;
  final bool canLeave;
  final VoidCallback onOpen;
  final VoidCallback onMembership;

  @override
  Widget build(BuildContext context) {
    final colors = Theme.of(context).colorScheme;
    return Card(
      clipBehavior: Clip.antiAlias,
      child: Row(
        children: [
          Expanded(
            child: InkWell(
              onTap: onOpen,
              child: Padding(
                padding: const EdgeInsets.all(15),
                child: Row(
                  children: [
                    Container(
                      width: 46,
                      height: 46,
                      decoration: BoxDecoration(
                        color: colors.secondaryContainer,
                        borderRadius: BorderRadius.circular(15),
                      ),
                      child: Icon(
                        Icons.groups_rounded,
                        color: colors.secondary,
                      ),
                    ),
                    const SizedBox(width: 12),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            community.name,
                            style: const TextStyle(fontWeight: FontWeight.w800),
                          ),
                          if (community.description.isNotEmpty) ...[
                            const SizedBox(height: 3),
                            Text(
                              community.description,
                              maxLines: 2,
                              overflow: TextOverflow.ellipsis,
                              style: Theme.of(context).textTheme.bodySmall,
                            ),
                          ],
                          const SizedBox(height: 5),
                          Text(
                            '${community.members.length} members · created ${_communityDate(community.createdAtMs)}${isAdmin ? ' · admin' : ''}',
                            style: Theme.of(context).textTheme.bodySmall,
                          ),
                        ],
                      ),
                    ),
                  ],
                ),
              ),
            ),
          ),
          const SizedBox(width: 6),
          if (joined && canLeave)
            PopupMenuButton<String>(
              tooltip: 'Community options',
              onSelected: (_) => onMembership(),
              itemBuilder: (context) => const [
                PopupMenuItem(value: 'leave', child: Text('Leave community')),
              ],
            )
          else if (!joined)
            Padding(
              padding: const EdgeInsets.only(right: 12),
              child: FilledButton.tonal(
                onPressed: onMembership,
                child: const Text('Join'),
              ),
            ),
          const SizedBox(width: 5),
        ],
      ),
    );
  }
}

String _communityDate(int timestamp) {
  if (timestamp <= 0) return 'date unavailable';
  final date = DateTime.fromMillisecondsSinceEpoch(timestamp).toLocal();
  return '${date.year}-${date.month.toString().padLeft(2, '0')}-${date.day.toString().padLeft(2, '0')}';
}

class _CreateCommunityDialog extends StatefulWidget {
  const _CreateCommunityDialog();

  @override
  State<_CreateCommunityDialog> createState() => _CreateCommunityDialogState();
}

class _CreateCommunityDialogState extends State<_CreateCommunityDialog> {
  final _formKey = GlobalKey<FormState>();
  final _nameController = TextEditingController();
  final _descriptionController = TextEditingController();

  @override
  void dispose() {
    _nameController.dispose();
    _descriptionController.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return AlertDialog(
      title: const Text('Create a community'),
      content: Form(
        key: _formKey,
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            TextFormField(
              controller: _nameController,
              maxLength: 50,
              decoration: const InputDecoration(labelText: 'Name'),
              validator: (value) => (value ?? '').trim().length < 2
                  ? 'Use at least 2 characters.'
                  : null,
            ),
            TextFormField(
              controller: _descriptionController,
              maxLength: 160,
              minLines: 2,
              maxLines: 3,
              decoration: const InputDecoration(labelText: 'What is it about?'),
            ),
          ],
        ),
      ),
      actions: [
        TextButton(
          onPressed: () => Navigator.pop(context),
          child: const Text('Cancel'),
        ),
        FilledButton(
          onPressed: () {
            if (!_formKey.currentState!.validate()) return;
            Navigator.pop(context, (
              _nameController.text.trim(),
              _descriptionController.text.trim(),
            ));
          },
          child: const Text('Create'),
        ),
      ],
    );
  }
}

class _SectionHeading extends StatelessWidget {
  const _SectionHeading({required this.title, required this.count});

  final String title;
  final int count;

  @override
  Widget build(BuildContext context) {
    return Row(
      children: [
        Text(
          title,
          style: Theme.of(context).textTheme.titleMedium
              ?.copyWith(fontWeight: FontWeight.w800),
        ),
        const SizedBox(width: 8),
        Container(
          padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
          decoration: BoxDecoration(
            color: Theme.of(context).colorScheme.surfaceContainerHighest,
            borderRadius: BorderRadius.circular(20),
          ),
          child: Text('$count', style: Theme.of(context).textTheme.labelSmall),
        ),
      ],
    );
  }
}

class _ProfileStat extends StatelessWidget {
  const _ProfileStat({required this.label, required this.count, this.onTap});

  final String label;
  final int count;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    return InkWell(
      borderRadius: BorderRadius.circular(12),
      onTap: onTap,
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 5, vertical: 4),
        child: Column(
          children: [
            Text('$count', style: const TextStyle(fontWeight: FontWeight.w800)),
            Text(
              label,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              textAlign: TextAlign.center,
              style: Theme.of(context).textTheme.bodySmall,
            ),
          ],
        ),
      ),
    );
  }
}

class _EmptyState extends StatelessWidget {
  const _EmptyState({
    required this.icon,
    required this.title,
    required this.message,
  });

  final IconData icon;
  final String title;
  final String message;

  @override
  Widget build(BuildContext context) {
    final colors = Theme.of(context).colorScheme;
    return Center(
      child: Padding(
        padding: const EdgeInsets.symmetric(vertical: 38, horizontal: 22),
        child: ConstrainedBox(
          constraints: const BoxConstraints(maxWidth: 430),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              Container(
                width: 58,
                height: 58,
                decoration: BoxDecoration(
                  color: colors.primaryContainer,
                  borderRadius: BorderRadius.circular(20),
                ),
                child: Icon(icon, size: 27, color: colors.primary),
              ),
              const SizedBox(height: 16),
              Text(
                title,
                textAlign: TextAlign.center,
                style: Theme.of(context).textTheme.titleLarge,
              ),
              const SizedBox(height: 6),
              Text(
                message,
                textAlign: TextAlign.center,
                style: Theme.of(context).textTheme.bodyMedium
                    ?.copyWith(color: colors.onSurfaceVariant),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _SmallEmpty extends StatelessWidget {
  const _SmallEmpty({required this.text});

  final String text;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: Theme.of(context).colorScheme.surfaceContainerLow,
        border: Border.all(color: Theme.of(context).colorScheme.outlineVariant),
        borderRadius: BorderRadius.circular(18),
      ),
      child: Row(
        children: [
          Icon(
            Icons.info_outline_rounded,
            size: 19,
            color: Theme.of(context).colorScheme.primary,
          ),
          const SizedBox(width: 10),
          Expanded(
            child: Text(text, style: Theme.of(context).textTheme.bodyMedium),
          ),
        ],
      ),
    );
  }
}

class _LoadingState extends StatelessWidget {
  const _LoadingState();

  @override
  Widget build(BuildContext context) => Center(
    child: Column(
      mainAxisSize: MainAxisSize.min,
      children: [
        const SizedBox(
          width: 28,
          height: 28,
          child: CircularProgressIndicator(strokeWidth: 2.5),
        ),
        const SizedBox(height: 12),
        Text(
          'Loading',
          style: Theme.of(context).textTheme.labelLarge
              ?.copyWith(color: Theme.of(context).colorScheme.onSurfaceVariant),
        ),
      ],
    ),
  );
}

class _ErrorState extends StatelessWidget {
  const _ErrorState({required this.title, required this.message});

  final String title;
  final String message;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Center(
      child: Padding(
        padding: const EdgeInsets.all(22),
        child: ConstrainedBox(
          constraints: const BoxConstraints(maxWidth: 430),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              Icon(
                Icons.cloud_off_outlined,
                size: 30,
                color: theme.colorScheme.error,
              ),
              const SizedBox(height: 12),
              Text(
                title,
                textAlign: TextAlign.center,
                style: theme.textTheme.titleMedium,
              ),
              const SizedBox(height: 5),
              Text(
                message,
                textAlign: TextAlign.center,
                style: theme.textTheme.bodyMedium?.copyWith(
                  color: theme.colorScheme.onSurfaceVariant,
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

void _showSnack(BuildContext context, String message) {
  ScaffoldMessenger.maybeOf(context)
    ?..hideCurrentSnackBar()
    ..showSnackBar(SnackBar(content: Text(message)));
}
