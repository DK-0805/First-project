import 'package:firebase_auth/firebase_auth.dart';
import 'package:material_ui/material_ui.dart';
import 'package:share_plus/share_plus.dart';
import 'package:video_player/video_player.dart';

import 'chatledger_repository.dart';
import 'design_system.dart';
import 'markdown_text.dart';
import 'models.dart';
import 'text_entry_dialog.dart';

typedef OpenProfile = void Function(String uid);

class UserAvatar extends StatelessWidget {
  const UserAvatar({
    required this.name,
    required this.photoURL,
    this.radius = 20,
    super.key,
  });

  final String name;
  final String? photoURL;
  final double radius;

  @override
  Widget build(BuildContext context) {
    final colors = Theme.of(context).colorScheme;
    final photo = photoURL?.trim() ?? '';
    return CircleAvatar(
      radius: radius,
      backgroundColor: colors.primaryContainer,
      foregroundColor: colors.onPrimaryContainer,
      backgroundImage: photo.isNotEmpty ? NetworkImage(photo) : null,
      child: photo.isEmpty
          ? Text(
              name.trim().isEmpty ? 'C' : name.trim()[0].toUpperCase(),
              style: const TextStyle(fontWeight: FontWeight.w700),
            )
          : null,
    );
  }
}

class PostCard extends StatelessWidget {
  const PostCard({
    required this.post,
    required this.user,
    required this.repository,
    required this.onOpenProfile,
    this.communityId,
    super.key,
  });

  final ChatPost post;
  final User user;
  final ChatLedgerRepository repository;
  final OpenProfile onOpenProfile;
  final String? communityId;

  Future<void> _toggleReaction(
    BuildContext context,
    String field,
    bool active,
  ) async {
    try {
      await repository.togglePostReaction(
        communityId: communityId,
        postId: post.id,
        field: field,
        uid: user.uid,
        active: active,
      );
    } catch (_) {
      if (context.mounted) {
        _showMessage(context, 'Could not update that post. Please try again.');
      }
    }
  }

  Future<void> _editPost(BuildContext context) async {
    final updated = await showTextEntryDialog(
      context: context,
      title: 'Edit thread',
      initialText: post.content,
      label: 'What’s on your mind?',
      maxLength: 600,
      minLines: 3,
      maxLines: 8,
    );
    if (!context.mounted) return;
    if (updated == null || updated.isEmpty || updated == post.content) return;
    try {
      await repository.updatePost(
        communityId: communityId,
        postId: post.id,
        content: updated,
      );
      if (context.mounted) _showMessage(context, 'Thread updated.');
    } catch (_) {
      if (context.mounted) {
        _showMessage(context, 'Could not save your edit. Please try again.');
      }
    }
  }

  Future<void> _deletePost(BuildContext context) async {
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        title: const Text('Delete this thread?'),
        content: const Text('This can’t be undone.'),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(context, false),
            child: const Text('Cancel'),
          ),
          FilledButton.tonal(
            onPressed: () => Navigator.pop(context, true),
            child: const Text('Delete'),
          ),
        ],
      ),
    );
    if (confirmed != true) return;
    try {
      await repository.deletePost(communityId: communityId, postId: post.id);
    } catch (_) {
      if (context.mounted) {
        _showMessage(context, 'Could not delete the thread. Please try again.');
      }
    }
  }

  Future<void> _toggleRepost(BuildContext context, bool active) async {
    try {
      await repository.toggleRepost(
        communityId: communityId,
        postId: post.id,
        uid: user.uid,
        active: !active,
      );
    } catch (_) {
      if (context.mounted) {
        _showMessage(context, 'Could not update the repost. Please try again.');
      }
    }
  }

  Future<void> _toggleArchive(BuildContext context) async {
    try {
      await repository.toggleArchive(
        communityId: communityId,
        postId: post.id,
        uid: user.uid,
        active: !post.archivedBy.contains(user.uid),
      );
    } catch (_) {
      if (context.mounted) {
        _showMessage(
          context,
          'Could not update your archive. Please try again.',
        );
      }
    }
  }

  Future<void> _share(BuildContext context) async {
    try {
      await SharePlus.instance.share(
        ShareParams(
          title: 'ChatLedger thread by ${post.authorName}',
          text: post.content,
        ),
      );
    } catch (_) {
      if (context.mounted) {
        _showMessage(context, 'Could not share this thread.');
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final isMine = post.authorUid == user.uid;
    final isLiked = post.likes.contains(user.uid);
    final isSaved = post.saves.contains(user.uid);
    final isReposted = post.reposts.contains(user.uid);
    return Card(
      child: Padding(
        padding: const EdgeInsets.fromLTRB(16, 16, 16, 12),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                GestureDetector(
                  onTap: post.authorUid.isEmpty
                      ? null
                      : () => onOpenProfile(post.authorUid),
                  child: UserAvatar(
                    name: post.authorName,
                    photoURL: post.authorPhoto,
                    radius: 21,
                  ),
                ),
                const SizedBox(width: 11),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      GestureDetector(
                        onTap: post.authorUid.isEmpty
                            ? null
                            : () => onOpenProfile(post.authorUid),
                        child: Text(
                          post.authorName,
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: const TextStyle(fontWeight: FontWeight.w700),
                        ),
                      ),
                      const SizedBox(height: 2),
                      Text(
                        '${_relativeTime(post.createdAtMs)}${post.editedAtMs == null ? '' : ' · edited'}',
                        style: theme.textTheme.bodySmall?.copyWith(
                          color: theme.colorScheme.onSurfaceVariant,
                        ),
                      ),
                    ],
                  ),
                ),
                if (isMine)
                  PopupMenuButton<String>(
                    tooltip: 'Thread options',
                    onSelected: (value) => value == 'edit'
                        ? _editPost(context)
                        : value == 'delete'
                        ? _deletePost(context)
                        : _toggleArchive(context),
                    itemBuilder: (context) => [
                      PopupMenuItem(
                        value: 'edit',
                        child: ListTile(
                          contentPadding: EdgeInsets.zero,
                          leading: Icon(Icons.edit_outlined),
                          title: Text('Edit'),
                        ),
                      ),
                      PopupMenuItem(
                        value: 'archive',
                        child: ListTile(
                          contentPadding: EdgeInsets.zero,
                          leading: Icon(
                            post.archivedBy.contains(user.uid)
                                ? Icons.unarchive_outlined
                                : Icons.archive_outlined,
                          ),
                          title: Text(
                            post.archivedBy.contains(user.uid)
                                ? 'Restore from archive'
                                : 'Archive',
                          ),
                        ),
                      ),
                      const PopupMenuItem(
                        value: 'delete',
                        child: ListTile(
                          contentPadding: EdgeInsets.zero,
                          leading: Icon(Icons.delete_outline),
                          title: Text('Delete'),
                        ),
                      ),
                    ],
                  ),
              ],
            ),
            const SizedBox(height: 13),
            MarkdownText(
              data: post.content,
              style: theme.textTheme.bodyLarge,
              onMentionTap: (username) async {
                try {
                  final mentionedUid = await repository.findUidByUsername(
                    username,
                  );
                  if (mentionedUid == null) {
                    if (context.mounted) {
                      _showMessage(context, 'No profile found for @$username.');
                    }
                    return;
                  }
                  onOpenProfile(mentionedUid);
                } catch (_) {
                  if (context.mounted) {
                    _showMessage(context, 'Could not open that profile.');
                  }
                }
              },
            ),
            if (post.media.isNotEmpty) ...[
              const SizedBox(height: 12),
              _PostMediaGallery(media: post.media),
            ],
            if (post.poll case final poll?) ...[
              const SizedBox(height: 12),
              _PostPoll(
                poll: poll,
                post: post,
                user: user,
                repository: repository,
                communityId: communityId,
              ),
            ],
            const SizedBox(height: 12),
            Wrap(
              alignment: WrapAlignment.spaceBetween,
              crossAxisAlignment: WrapCrossAlignment.center,
              runSpacing: 2,
              children: [
                _PostAction(
                  icon: isLiked
                      ? Icons.favorite_rounded
                      : Icons.favorite_border_rounded,
                  label: _count(post.likes.length),
                  active: isLiked,
                  onTap: () => _toggleReaction(context, 'likes', !isLiked),
                ),
                _PostAction(
                  icon: Icons.mode_comment_outlined,
                  label: _count(post.comments.length),
                  onTap: () => showCommentsSheet(
                    context: context,
                    post: post,
                    user: user,
                    repository: repository,
                    communityId: communityId,
                    onOpenProfile: onOpenProfile,
                  ),
                ),
                _PostAction(
                  icon: Icons.repeat_rounded,
                  label: _count(post.reposts.length),
                  active: isReposted,
                  onTap: () => _toggleRepost(context, isReposted),
                ),
                _PostAction(
                  icon: Icons.share_outlined,
                  label: 'Share',
                  onTap: () => _share(context),
                ),
                _PostAction(
                  icon: isSaved
                      ? Icons.bookmark_rounded
                      : Icons.bookmark_border_rounded,
                  label: isSaved ? 'Saved' : 'Save',
                  active: isSaved,
                  onTap: () => _toggleReaction(context, 'saves', !isSaved),
                ),
              ],
            ),
          ],
        ),
      ),
    );
  }
}

class _PostAction extends StatelessWidget {
  const _PostAction({
    required this.icon,
    required this.label,
    required this.onTap,
    this.active = false,
  });

  final IconData icon;
  final String label;
  final VoidCallback onTap;
  final bool active;

  @override
  Widget build(BuildContext context) {
    final colors = Theme.of(context).colorScheme;
    return Padding(
      padding: const EdgeInsets.only(right: 4),
      child: InkWell(
        borderRadius: BorderRadius.circular(20),
        onTap: onTap,
        child: Padding(
          padding: const EdgeInsets.symmetric(vertical: 5, horizontal: 3),
          child: Row(
            mainAxisSize: MainAxisSize.min,
            children: [
              AnimatedSwitcher(
                duration: const Duration(milliseconds: 180),
                switchInCurve: Curves.easeOutBack,
                switchOutCurve: Curves.easeIn,
                transitionBuilder: (child, animation) =>
                    ScaleTransition(scale: animation, child: child),
                child: Icon(
                  icon,
                  key: ValueKey(icon),
                  size: 19,
                  color: active ? colors.primary : colors.onSurfaceVariant,
                ),
              ),
              const SizedBox(width: 6),
              Text(
                label,
                style: TextStyle(
                  color: active ? colors.primary : colors.onSurfaceVariant,
                  fontSize: 12,
                  fontWeight: active ? FontWeight.w700 : FontWeight.w500,
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _PostMediaGallery extends StatelessWidget {
  const _PostMediaGallery({required this.media});

  final List<ChatMedia> media;

  @override
  Widget build(BuildContext context) {
    if (media.length == 1) {
      return _MediaTile(media: media.single);
    }
    return ClipRRect(
      borderRadius: BorderRadius.circular(16),
      child: GridView.builder(
        shrinkWrap: true,
        physics: const NeverScrollableScrollPhysics(),
        itemCount: media.length,
        gridDelegate: SliverGridDelegateWithFixedCrossAxisCount(
          crossAxisCount: media.length == 2 ? 2 : 2,
          crossAxisSpacing: 3,
          mainAxisSpacing: 3,
          childAspectRatio: 1.1,
        ),
        itemBuilder: (context, index) => _MediaTile(media: media[index]),
      ),
    );
  }
}

class _MediaTile extends StatelessWidget {
  const _MediaTile({required this.media});

  final ChatMedia media;

  @override
  Widget build(BuildContext context) {
    if (media.type == 'video') return _VideoAttachment(url: media.url);
    return ClipRRect(
      borderRadius: BorderRadius.circular(16),
      child: AspectRatio(
        aspectRatio: 1.2,
        child: Image.network(
          media.url,
          fit: media.type == 'sticker' ? BoxFit.contain : BoxFit.cover,
          errorBuilder: (context, error, stackTrace) => const ColoredBox(
            color: Color(0xFFE9EFEC),
            child: Center(child: Icon(Icons.broken_image_outlined)),
          ),
        ),
      ),
    );
  }
}

class _VideoAttachment extends StatefulWidget {
  const _VideoAttachment({required this.url});

  final String url;

  @override
  State<_VideoAttachment> createState() => _VideoAttachmentState();
}

class _VideoAttachmentState extends State<_VideoAttachment> {
  late final VideoPlayerController _controller;
  Object? _error;

  @override
  void initState() {
    super.initState();
    _controller = VideoPlayerController.networkUrl(Uri.parse(widget.url))
      ..addListener(_onVideoChanged);
    _controller.initialize().then(
      (_) {
        if (mounted) setState(() {});
      },
      onError: (Object error) {
        _error = error;
        if (mounted) setState(() {});
      },
    );
  }

  void _onVideoChanged() {
    if (mounted) setState(() {});
  }

  @override
  void dispose() {
    _controller.removeListener(_onVideoChanged);
    _controller.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    if (_error != null) {
      return const AspectRatio(
        aspectRatio: 16 / 9,
        child: ColoredBox(
          color: Color(0xFF151B1A),
          child: Center(child: Icon(Icons.broken_image_outlined)),
        ),
      );
    }
    if (!_controller.value.isInitialized) {
      return const AspectRatio(
        aspectRatio: 16 / 9,
        child: Center(child: CircularProgressIndicator()),
      );
    }
    return ClipRRect(
      borderRadius: BorderRadius.circular(16),
      child: AspectRatio(
        aspectRatio: _controller.value.aspectRatio,
        child: Stack(
          alignment: Alignment.center,
          children: [
            VideoPlayer(_controller),
            IconButton.filledTonal(
              tooltip: _controller.value.isPlaying
                  ? 'Pause video'
                  : 'Play video',
              onPressed: () => _controller.value.isPlaying
                  ? _controller.pause()
                  : _controller.play(),
              icon: Icon(
                _controller.value.isPlaying
                    ? Icons.pause_rounded
                    : Icons.play_arrow_rounded,
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _PostPoll extends StatelessWidget {
  const _PostPoll({
    required this.poll,
    required this.post,
    required this.user,
    required this.repository,
    required this.communityId,
  });

  final ChatPoll poll;
  final ChatPost post;
  final User user;
  final ChatLedgerRepository repository;
  final String? communityId;

  Future<void> _vote(BuildContext context, String optionId) async {
    try {
      await repository.togglePollVote(
        communityId: communityId,
        postId: post.id,
        optionId: optionId,
        uid: user.uid,
      );
    } catch (_) {
      if (context.mounted) {
        _showMessage(context, 'Could not save your vote. Please try again.');
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final closed =
        poll.endsAtMs != null &&
        DateTime.now().millisecondsSinceEpoch >= poll.endsAtMs!;
    final colors = Theme.of(context).colorScheme;
    return Container(
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        border: Border.all(color: colors.outlineVariant),
        borderRadius: BorderRadius.circular(16),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            poll.question,
            style: const TextStyle(fontWeight: FontWeight.w700),
          ),
          const SizedBox(height: 10),
          for (final option in poll.options)
            Padding(
              padding: const EdgeInsets.only(bottom: 7),
              child: _PollOption(
                option: option,
                totalVotes: poll.totalVotes,
                selected: option.voters.contains(user.uid),
                canVote: !closed,
                onTap: () => _vote(context, option.id),
              ),
            ),
          Text(
            '${poll.totalVotes} votes${closed ? ' · Poll ended' : ' · Tap to vote or change your vote'}',
            style: Theme.of(context).textTheme.bodySmall,
          ),
        ],
      ),
    );
  }
}

class _PollOption extends StatelessWidget {
  const _PollOption({
    required this.option,
    required this.totalVotes,
    required this.selected,
    required this.canVote,
    required this.onTap,
  });

  final ChatPollOption option;
  final int totalVotes;
  final bool selected;
  final bool canVote;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final percent = totalVotes == 0 ? 0.0 : option.voters.length / totalVotes;
    final colors = Theme.of(context).colorScheme;
    return InkWell(
      onTap: canVote ? onTap : null,
      borderRadius: BorderRadius.circular(10),
      child: Stack(
        children: [
          Positioned.fill(
            child: ClipRRect(
              borderRadius: BorderRadius.circular(10),
              child: LinearProgressIndicator(
                value: percent,
                backgroundColor: colors.surfaceContainerHighest,
                color: selected
                    ? colors.primaryContainer
                    : colors.secondaryContainer,
              ),
            ),
          ),
          Padding(
            padding: const EdgeInsets.symmetric(horizontal: 11, vertical: 9),
            child: Row(
              children: [
                Expanded(child: Text(option.text)),
                Text('${(percent * 100).round()}%'),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

Future<void> showCommentsSheet({
  required BuildContext context,
  required ChatPost post,
  required User user,
  required ChatLedgerRepository repository,
  required OpenProfile onOpenProfile,
  String? communityId,
}) {
  return showModalBottomSheet<void>(
    context: context,
    isScrollControlled: true,
    useSafeArea: true,
    showDragHandle: true,
    builder: (_) => ResponsiveContent(
      maxWidth: 760,
      child: _CommentsSheet(
        post: post,
        user: user,
        repository: repository,
        communityId: communityId,
        onOpenProfile: onOpenProfile,
      ),
    ),
  );
}

class _CommentsSheet extends StatefulWidget {
  const _CommentsSheet({
    required this.post,
    required this.user,
    required this.repository,
    required this.onOpenProfile,
    this.communityId,
  });

  final ChatPost post;
  final User user;
  final ChatLedgerRepository repository;
  final OpenProfile onOpenProfile;
  final String? communityId;

  @override
  State<_CommentsSheet> createState() => _CommentsSheetState();
}

class _CommentsSheetState extends State<_CommentsSheet> {
  final _controller = TextEditingController();
  late List<ChatComment> _comments;
  bool _sending = false;

  @override
  void initState() {
    super.initState();
    _comments = [...widget.post.comments];
  }

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  Future<void> _sendComment() async {
    final text = _controller.text.trim();
    if (text.isEmpty || _sending) return;
    setState(() => _sending = true);
    final comment = ChatComment(
      id: 'c-${DateTime.now().microsecondsSinceEpoch}',
      authorUid: widget.user.uid,
      authorName: widget.user.displayName ?? 'Member',
      authorPhoto: widget.user.photoURL ?? '',
      text: text.length > 320 ? text.substring(0, 320) : text,
      createdAtMs: DateTime.now().millisecondsSinceEpoch,
    );
    try {
      await widget.repository.addComment(
        communityId: widget.communityId,
        postId: widget.post.id,
        comment: comment,
      );
      if (mounted) {
        setState(() => _comments = [..._comments, comment]);
        _controller.clear();
      }
    } catch (_) {
      if (mounted) {
        _showMessage(context, 'Could not post your reply. Try again.');
      }
    } finally {
      if (mounted) setState(() => _sending = false);
    }
  }

  Future<void> _toggleLike(ChatComment comment) async {
    try {
      await widget.repository.toggleCommentLike(
        communityId: widget.communityId,
        postId: widget.post.id,
        commentId: comment.id,
        uid: widget.user.uid,
      );
      if (mounted) {
        setState(() {
          _comments = _comments.map((item) {
            if (item.id != comment.id) return item;
            final likes = [...item.likes];
            if (likes.contains(widget.user.uid)) {
              likes.remove(widget.user.uid);
            } else {
              likes.add(widget.user.uid);
            }
            return ChatComment(
              id: item.id,
              authorUid: item.authorUid,
              authorName: item.authorName,
              authorPhoto: item.authorPhoto,
              text: item.text,
              createdAtMs: item.createdAtMs,
              likes: likes,
            );
          }).toList();
        });
      }
    } catch (_) {
      if (mounted) {
        _showMessage(context, 'Could not update the reply reaction.');
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final bottomInset = MediaQuery.viewInsetsOf(context).bottom;
    return Padding(
      padding: EdgeInsets.only(bottom: bottomInset),
      child: SizedBox(
        height: MediaQuery.sizeOf(context).height * .78,
        child: Column(
          children: [
            Padding(
              padding: const EdgeInsets.fromLTRB(20, 2, 20, 12),
              child: Row(
                children: [
                  Text(
                    'Replies',
                    style: Theme.of(context).textTheme.titleLarge
                        ?.copyWith(fontWeight: FontWeight.w800),
                  ),
                  const SizedBox(width: 8),
                  Text(
                    '${_comments.length}',
                    style: TextStyle(
                      color: Theme.of(context).colorScheme.onSurfaceVariant,
                    ),
                  ),
                ],
              ),
            ),
            const Divider(height: 1),
            Expanded(
              child: _comments.isEmpty
                  ? const Center(
                      child: Text('No replies yet. Start the conversation.'),
                    )
                  : ListView.separated(
                      padding: const EdgeInsets.all(16),
                      itemCount: _comments.length,
                      separatorBuilder: (_, _) => const SizedBox(height: 18),
                      itemBuilder: (context, index) {
                        final comment = _comments[index];
                        final liked = comment.likes.contains(widget.user.uid);
                        return Row(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            GestureDetector(
                              onTap: comment.authorUid.isEmpty
                                  ? null
                                  : () {
                                      Navigator.pop(context);
                                      widget.onOpenProfile(comment.authorUid);
                                    },
                              child: UserAvatar(
                                name: comment.authorName,
                                photoURL: comment.authorPhoto,
                                radius: 17,
                              ),
                            ),
                            const SizedBox(width: 10),
                            Expanded(
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Row(
                                    children: [
                                      Expanded(
                                        child: Text(
                                          comment.authorName,
                                          style: const TextStyle(
                                            fontWeight: FontWeight.w700,
                                          ),
                                        ),
                                      ),
                                      Text(
                                        _relativeTime(comment.createdAtMs),
                                        style: Theme.of(context)
                                            .textTheme
                                            .bodySmall,
                                      ),
                                    ],
                                  ),
                                  const SizedBox(height: 3),
                                  Text(comment.text),
                                  TextButton.icon(
                                    onPressed: () => _toggleLike(comment),
                                    icon: Icon(
                                      liked
                                          ? Icons.favorite_rounded
                                          : Icons.favorite_border_rounded,
                                      size: 16,
                                      color: liked
                                          ? Theme.of(context)
                                                .colorScheme
                                                .primary
                                          : null,
                                    ),
                                    label: Text('${comment.likes.length}'),
                                    style: TextButton.styleFrom(
                                      padding: const EdgeInsets.symmetric(
                                        horizontal: 4,
                                        vertical: 3,
                                      ),
                                      visualDensity: VisualDensity.compact,
                                    ),
                                  ),
                                ],
                              ),
                            ),
                          ],
                        );
                      },
                    ),
            ),
            const Divider(height: 1),
            Padding(
              padding: const EdgeInsets.fromLTRB(16, 10, 16, 12),
              child: Row(
                crossAxisAlignment: CrossAxisAlignment.end,
                children: [
                  UserAvatar(
                    name: widget.user.displayName ?? 'Member',
                    photoURL: widget.user.photoURL,
                    radius: 18,
                  ),
                  const SizedBox(width: 10),
                  Expanded(
                    child: TextField(
                      controller: _controller,
                      minLines: 1,
                      maxLines: 4,
                      maxLength: 320,
                      decoration: const InputDecoration(
                        hintText: 'Write a reply…',
                        counterText: '',
                        contentPadding: EdgeInsets.symmetric(
                          horizontal: 14,
                          vertical: 12,
                        ),
                      ),
                    ),
                  ),
                  const SizedBox(width: 8),
                  IconButton.filled(
                    onPressed: _sending ? null : _sendComment,
                    tooltip: 'Send reply',
                    icon: _sending
                        ? const SizedBox(
                            width: 17,
                            height: 17,
                            child: CircularProgressIndicator(strokeWidth: 2),
                          )
                        : const Icon(Icons.arrow_upward_rounded),
                  ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}

void _showMessage(BuildContext context, String message) {
  ScaffoldMessenger.maybeOf(context)
    ?..hideCurrentSnackBar()
    ..showSnackBar(SnackBar(content: Text(message)));
}

String _count(int value) =>
    value > 999 ? '${(value / 1000).toStringAsFixed(1)}k' : '$value';

String _relativeTime(int timestamp) {
  final elapsed = DateTime.now().difference(
    DateTime.fromMillisecondsSinceEpoch(timestamp),
  );
  if (elapsed.isNegative || elapsed.inSeconds < 60) return 'now';
  if (elapsed.inMinutes < 60) return '${elapsed.inMinutes}m';
  if (elapsed.inHours < 24) return '${elapsed.inHours}h';
  if (elapsed.inDays < 7) return '${elapsed.inDays}d';
  return '${(elapsed.inDays / 7).floor()}w';
}
