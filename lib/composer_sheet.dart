import 'dart:typed_data';

import 'package:firebase_auth/firebase_auth.dart';
import 'package:image_picker/image_picker.dart';
import 'package:material_ui/material_ui.dart';

import 'chatledger_repository.dart';
import 'design_system.dart';
import 'markdown_text.dart';
import 'models.dart';
import 'post_widgets.dart';
import 'rich_composer_controller.dart';

Future<void> showComposeSheet({
  required BuildContext context,
  required ChatLedgerRepository repository,
  required User user,
  String? communityId,
  ValueChanged<String>? onPublished,
}) {
  return showModalBottomSheet<void>(
    context: context,
    isScrollControlled: true,
    useSafeArea: true,
    showDragHandle: true,
    builder: (_) => ResponsiveContent(
      maxWidth: 760,
      child: _ComposerSheet(
        repository: repository,
        user: user,
        communityId: communityId,
        onPublished: onPublished,
      ),
    ),
  );
}

class _ComposerSheet extends StatefulWidget {
  const _ComposerSheet({
    required this.repository,
    required this.user,
    this.communityId,
    this.onPublished,
  });

  final ChatLedgerRepository repository;
  final User user;
  final String? communityId;
  final ValueChanged<String>? onPublished;

  @override
  State<_ComposerSheet> createState() => _ComposerSheetState();
}

class _ComposerSheetState extends State<_ComposerSheet> {
  static const _mediaUploadAvailable = false;
  final _controller = RichComposerController();
  final _editorFocus = FocusNode();
  final _picker = ImagePicker();
  final _pollQuestion = TextEditingController();
  final _pollOptions = List.generate(4, (_) => TextEditingController());
  final List<_PendingMedia> _pendingMedia = [];
  late final Stream<List<ChatProfile>> _profiles;
  late final Stream<List<ChatCommunity>>? _communities;
  bool _preview = false;
  bool _showEmoji = false;
  bool _showPoll = false;
  bool _publishing = false;

  static const _emojis = [
    '😀',
    '🔥',
    '🚀',
    '💡',
    '👏',
    '❤️',
    '🎉',
    '✅',
    '💬',
    '🙌',
    '⚡',
    '✨',
    '😎',
    '🙏',
    '💼',
    '📈',
    '🤝',
    '🎯',
    '👀',
    '💯',
    '🫶',
    '🌟',
  ];

  @override
  void initState() {
    super.initState();
    _profiles = widget.repository.watchProfiles();
    _communities = widget.communityId == null
        ? null
        : widget.repository.watchCommunities();
    _controller.addListener(_onEditorChanged);
    _pollQuestion.addListener(_onEditorChanged);
    for (final option in _pollOptions) {
      option.addListener(_onEditorChanged);
    }
  }

  @override
  void dispose() {
    _controller.removeListener(_onEditorChanged);
    _pollQuestion.removeListener(_onEditorChanged);
    for (final option in _pollOptions) {
      option.removeListener(_onEditorChanged);
    }
    _controller.dispose();
    _editorFocus.dispose();
    _pollQuestion.dispose();
    for (final option in _pollOptions) {
      option.dispose();
    }
    super.dispose();
  }

  void _onEditorChanged() {
    if (mounted) setState(() {});
  }

  void _applyFormat(ComposerFormat format) {
    _controller.toggleFormat(format);
    _editorFocus.requestFocus();
  }

  void _formatLines(String prefix) {
    _controller.toggleBlockPrefix(prefix);
    _editorFocus.requestFocus();
  }

  Future<void> _pickPhotos() async {
    await _withPicker(() async {
      final files = await _picker.pickMultiImage();
      await _addMedia(files);
    });
  }

  Future<void> _pickVideo() async {
    await _withPicker(() async {
      final file = await _picker.pickVideo(source: ImageSource.gallery);
      if (file != null) await _addMedia([file]);
    });
  }

  Future<void> _takePhoto() async {
    await _withPicker(() async {
      final file = await _picker.pickImage(source: ImageSource.camera);
      if (file != null) await _addMedia([file]);
    });
  }

  Future<void> _pickGif() async {
    await _withPicker(() async {
      final file = await _picker.pickImage(source: ImageSource.gallery);
      if (file == null) return;
      if (!file.name.toLowerCase().endsWith('.gif')) {
        if (mounted) _showComposerMessage('Choose a GIF file to attach.');
        return;
      }
      await _addMedia([file], forcedType: 'gif');
    });
  }

  Future<void> _pickSticker() async {
    await _withPicker(() async {
      final file = await _picker.pickImage(source: ImageSource.gallery);
      if (file != null) await _addMedia([file], forcedType: 'sticker');
    });
  }

  Future<void> _withPicker(Future<void> Function() action) async {
    try {
      await action();
    } on Exception catch (error) {
      if (mounted) _showComposerMessage('Could not select media: $error');
    }
  }

  Future<void> _addMedia(List<XFile> files, {String? forcedType}) async {
    if (files.isEmpty) return;
    final additions = <_PendingMedia>[];
    for (final file in files) {
      final extension = file.name.split('.').last.toLowerCase();
      final isVideo = const {'mp4', 'mov', 'webm', 'm4v'}.contains(extension);
      final type =
          forcedType ??
          (isVideo
              ? 'video'
              : extension == 'gif'
              ? 'gif'
              : 'image');
      final maxBytes = type == 'video' ? 50 * 1024 * 1024 : 15 * 1024 * 1024;
      if (await file.length() > maxBytes) {
        if (mounted) {
          _showComposerMessage(
            type == 'video'
                ? 'Videos must be 50 MB or smaller.'
                : 'Images must be 15 MB or smaller.',
          );
        }
        continue;
      }
      additions.add(
        _PendingMedia(
          file: file,
          type: type,
          contentType: _contentType(extension, type),
        ),
      );
    }
    if (additions.isEmpty || !mounted) return;
    if (_pendingMedia.length + additions.length > 10) {
      _showComposerMessage('A thread can include up to 10 attachments.');
      return;
    }
    setState(() => _pendingMedia.addAll(additions));
  }

  String _contentType(String extension, String type) {
    if (type == 'video') {
      return switch (extension) {
        'webm' => 'video/webm',
        'mov' => 'video/quicktime',
        _ => 'video/mp4',
      };
    }
    if (extension == 'gif') return 'image/gif';
    return switch (extension) {
      'png' => 'image/png',
      'webp' => 'image/webp',
      'heic' => 'image/heic',
      _ => 'image/jpeg',
    };
  }

  ChatPoll? _draftPoll() {
    final question = _pollQuestion.text.trim();
    final options = _pollOptions
        .map((option) => option.text.trim())
        .where((text) => text.isNotEmpty)
        .toList();
    if (question.isEmpty || options.length < 2) return null;
    return ChatPoll(
      question: question,
      options: [
        for (var index = 0; index < options.length; index++)
          ChatPollOption(id: 'option-$index', text: options[index]),
      ],
      endsAtMs: DateTime.now()
          .add(const Duration(days: 7))
          .millisecondsSinceEpoch,
    );
  }

  void _showComposerMessage(String message) {
    ScaffoldMessenger.of(context)
        .showSnackBar(SnackBar(content: Text(message)));
  }

  bool get _hasDraft =>
      _controller.text.trim().isNotEmpty ||
      _pendingMedia.isNotEmpty ||
      (_showPoll && _draftPoll() != null);

  void _insertEmoji(String emoji) {
    final value = _controller.value;
    final selection = value.selection;
    final start = selection.isValid ? selection.start : value.text.length;
    final end = selection.isValid ? selection.end : value.text.length;
    final updated = value.text.replaceRange(start, end, emoji);
    _controller.value = TextEditingValue(
      text: updated,
      selection: TextSelection.collapsed(offset: start + emoji.length),
    );
    _editorFocus.requestFocus();
    setState(() => _showEmoji = false);
  }

  Future<void> _publish() async {
    final content = _controller.toMarkdown().trim();
    final visibleLength = _controller.text.trim().length;
    if (!_hasDraft || visibleLength > 600 || _publishing) return;
    if (_showPoll && _draftPoll() == null) {
      _showComposerMessage('Add a poll question and at least two options.');
      return;
    }
    setState(() => _publishing = true);
    var stage = 'uploading media';
    try {
      final postId =
          'post-${DateTime.now().microsecondsSinceEpoch}-${widget.user.uid}';
      final media = <ChatMedia>[];
      for (final item in _pendingMedia) {
        media.add(
          await widget.repository.uploadMedia(
            uid: widget.user.uid,
            ownerId: postId,
            fileName: item.file.name,
            contentType: item.contentType,
            type: item.type,
            bytes: await item.bytes,
          ),
        );
      }
      stage = 'publishing the post';
      await widget.repository.createPost(
        postId: postId,
        communityId: widget.communityId,
        authorUid: widget.user.uid,
        authorName: widget.user.displayName ?? 'Member',
        authorPhoto: widget.user.photoURL ?? '',
        content: content,
        media: media,
        poll: _showPoll ? _draftPoll() : null,
      );
      if (mounted) {
        Navigator.pop(context);
        widget.onPublished?.call(postId);
      }
    } on FirebaseException catch (error, stackTrace) {
      debugPrint(
        'ChatLedger $stage failed (${error.plugin}/${error.code}): '
        '${error.message}\n$stackTrace',
      );
      if (mounted) {
        final message = stage != 'uploading media'
            ? 'Could not publish the post (${error.plugin}/${error.code}). ${error.message ?? ''}'
            : error.code == 'bucket-not-found'
            ? 'Firebase Storage bucket not found. Enable Storage and verify the configured bucket.'
            : error.code == 'unauthorized' || error.code == 'permission-denied'
            ? 'Firebase denied this upload. Deploy storage.rules and confirm the account is signed in.'
            : error.code == 'unknown'
            ? 'Firebase Storage reported an unknown error. Check that Storage is enabled, the configured bucket exists, and storage.rules are deployed. ${error.message ?? ''}'
            : 'Could not upload media (${error.code}). ${error.message ?? ''}';
        _showComposerMessage(message);
      }
    } catch (error, stackTrace) {
      debugPrint('ChatLedger $stage failed: $error\n$stackTrace');
      if (mounted) {
        _showComposerMessage('Could not finish $stage: $error');
      }
    } finally {
      if (mounted) setState(() => _publishing = false);
    }
  }

  void _insertMention(String username) {
    if (_controller.replaceActiveMention(username.toLowerCase())) {
      _editorFocus.requestFocus();
    }
  }

  Widget _mentionSuggestionsFor(List<ChatProfile> profiles, String query) {
    final normalizedQuery = query.toLowerCase();
    final matches =
        profiles.where((profile) {
          final name = profile.displayName.toLowerCase();
          final username = profile.username.toLowerCase();
          return normalizedQuery.isEmpty ||
              name.contains(normalizedQuery) ||
              username.contains(normalizedQuery);
        }).toList()..sort(
          (a, b) => a.displayName.toLowerCase().compareTo(
            b.displayName.toLowerCase(),
          ),
        );
    if (matches.isEmpty) {
      return const Card(
        child: ListTile(dense: true, title: Text('No matching members')),
      );
    }
    return Card(
      clipBehavior: Clip.antiAlias,
      child: ConstrainedBox(
        constraints: const BoxConstraints(maxHeight: 224),
        child: ListView.builder(
          shrinkWrap: true,
          itemCount: matches.length,
          itemBuilder: (context, index) {
            final profile = matches[index];
            final username = profile.username.toLowerCase();
            final canMention = RegExp(r'^[a-z0-9._]{3,24}$').hasMatch(username);
            return ListTile(
              dense: true,
              enabled: canMention,
              leading: UserAvatar(
                name: profile.displayName.isEmpty
                    ? 'ChatLedger member'
                    : profile.displayName,
                photoURL: profile.photoURL,
                radius: 17,
              ),
              title: Text(
                profile.displayName.isEmpty
                    ? 'ChatLedger member'
                    : profile.displayName,
              ),
              subtitle: Text(
                canMention ? '@$username' : 'Set a username to be mentionable',
              ),
              onTap: canMention ? () => _insertMention(username) : null,
            );
          },
        ),
      ),
    );
  }

  Widget _buildMentionSuggestions() {
    final mention = _controller.activeMention;
    if (_preview || mention == null) return const SizedBox.shrink();
    return StreamBuilder<List<ChatProfile>>(
      stream: _profiles,
      builder: (context, profileSnapshot) {
        if (profileSnapshot.hasError) {
          return const Text('Member suggestions could not load.');
        }
        if (!profileSnapshot.hasData) {
          return const Padding(
            padding: EdgeInsets.all(10),
            child: LinearProgressIndicator(),
          );
        }
        final profiles = profileSnapshot.data!;
        if (_communities == null) {
          return _mentionSuggestionsFor(profiles, mention.query);
        }
        return StreamBuilder<List<ChatCommunity>>(
          stream: _communities,
          builder: (context, communitySnapshot) {
            if (communitySnapshot.hasError) {
              return const Text('Community members could not load.');
            }
            final community = communitySnapshot.data
                ?.where((item) => item.id == widget.communityId)
                .firstOrNull;
            if (community == null) {
              return const Padding(
                padding: EdgeInsets.all(10),
                child: LinearProgressIndicator(),
              );
            }
            final memberUids = community.members.toSet();
            return _mentionSuggestionsFor(
              profiles
                  .where((profile) => memberUids.contains(profile.uid))
                  .toList(),
              mention.query,
            );
          },
        );
      },
    );
  }

  @override
  Widget build(BuildContext context) {
    final colors = Theme.of(context).colorScheme;
    final inset = MediaQuery.viewInsetsOf(context).bottom;
    final content = _controller.text;
    final markdownContent = _controller.toMarkdown();
    return Padding(
      padding: EdgeInsets.only(bottom: inset),
      child: SingleChildScrollView(
        padding: const EdgeInsets.fromLTRB(20, 2, 20, 20),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          mainAxisSize: MainAxisSize.min,
          children: [
            Row(
              children: [
                UserAvatar(
                  name: widget.user.displayName ?? 'Member',
                  photoURL: widget.user.photoURL,
                  radius: 21,
                ),
                const SizedBox(width: 11),
                Expanded(
                  child: Text(
                    widget.communityId == null
                        ? 'Start a thread'
                        : 'Post to this community',
                    style: Theme.of(context).textTheme.titleMedium
                        ?.copyWith(fontWeight: FontWeight.w800),
                  ),
                ),
                TextButton(
                  onPressed: () => setState(() => _preview = !_preview),
                  child: Text(_preview ? 'Write' : 'Preview'),
                ),
              ],
            ),
            const SizedBox(height: 14),
            if (_preview)
              Container(
                constraints: const BoxConstraints(minHeight: 140),
                width: double.infinity,
                padding: const EdgeInsets.all(14),
                decoration: BoxDecoration(
                  color: colors.surfaceContainerLow,
                  borderRadius: BorderRadius.circular(16),
                ),
                child: content.trim().isEmpty
                    ? _pendingMedia.isEmpty && _draftPoll() == null
                          ? Text(
                              'Nothing to preview yet…',
                              style: TextStyle(color: colors.onSurfaceVariant),
                            )
                          : _DraftPreview(
                              content: markdownContent,
                              media: _pendingMedia,
                              poll: _showPoll ? _draftPoll() : null,
                            )
                    : _DraftPreview(
                        content: markdownContent,
                        media: _pendingMedia,
                        poll: _showPoll ? _draftPoll() : null,
                      ),
              )
            else
              TextField(
                controller: _controller,
                focusNode: _editorFocus,
                autofocus: true,
                inputFormatters: const [BlockContinuationFormatter()],
                maxLength: 600,
                minLines: 5,
                maxLines: 9,
                style: const TextStyle(height: 1.48),
                decoration: const InputDecoration(
                  hintText: 'Share an idea, update, or question…',
                  counterText: '',
                  contentPadding: EdgeInsets.all(14),
                ),
              ),
            if (!_preview) _buildMentionSuggestions(),
            if (!_preview && _pendingMedia.isNotEmpty)
              _MediaDraftStrip(
                media: _pendingMedia,
                onRemove: (index) =>
                    setState(() => _pendingMedia.removeAt(index)),
              ),
            if (!_preview && _showPoll)
              _PollDraftFields(
                questionController: _pollQuestion,
                optionControllers: _pollOptions,
              ),
            const SizedBox(height: 9),
            if (!_mediaUploadAvailable)
              Padding(
                padding: const EdgeInsets.only(bottom: 6),
                child: Text(
                  'Photo and video posts are paused until Firebase Storage is available.',
                  style: Theme.of(context).textTheme.bodySmall
                      ?.copyWith(color: colors.onSurfaceVariant),
                ),
              ),
            Wrap(
              spacing: 2,
              runSpacing: 4,
              children: [
                _FormatButton(
                  label: 'B',
                  tooltip: 'Bold',
                  active: _controller.isFormatActive(ComposerFormat.bold),
                  onPressed: () => _applyFormat(ComposerFormat.bold),
                ),
                _FormatButton(
                  label: 'I',
                  tooltip: 'Italic',
                  italic: true,
                  active: _controller.isFormatActive(ComposerFormat.italic),
                  onPressed: () => _applyFormat(ComposerFormat.italic),
                ),
                _FormatButton(
                  label: 'S',
                  tooltip: 'Strikethrough',
                  active: _controller.isFormatActive(ComposerFormat.strike),
                  onPressed: () => _applyFormat(ComposerFormat.strike),
                ),
                _FormatButton(
                  label: '</>',
                  tooltip: 'Inline code',
                  active: _controller.isFormatActive(ComposerFormat.code),
                  onPressed: () => _applyFormat(ComposerFormat.code),
                ),
                IconButton(
                  tooltip: 'Bullet list',
                  visualDensity: VisualDensity.compact,
                  onPressed: () => _formatLines('• '),
                  icon: const Icon(Icons.format_list_bulleted_rounded),
                ),
                IconButton(
                  tooltip: 'Quote',
                  visualDensity: VisualDensity.compact,
                  onPressed: () => _formatLines('│ '),
                  icon: const Icon(Icons.format_quote_rounded),
                ),
                IconButton(
                  tooltip: 'Add emoji',
                  visualDensity: VisualDensity.compact,
                  onPressed: () => setState(() => _showEmoji = !_showEmoji),
                  icon: const Icon(Icons.emoji_emotions_outlined),
                ),
                PopupMenuButton<String>(
                  tooltip: 'Media uploads are unavailable; add a poll',
                  onSelected: (action) {
                    switch (action) {
                      case 'photos':
                        _pickPhotos();
                      case 'video':
                        _pickVideo();
                      case 'camera':
                        _takePhoto();
                      case 'gif':
                        _pickGif();
                      case 'sticker':
                        _pickSticker();
                      case 'poll':
                        setState(() => _showPoll = !_showPoll);
                    }
                  },
                  itemBuilder: (context) => const [
                    PopupMenuItem(
                      enabled: false,
                      value: 'photos',
                      child: Text('Photos (Storage not set up)'),
                    ),
                    PopupMenuItem(
                      enabled: false,
                      value: 'video',
                      child: Text('Videos (Storage not set up)'),
                    ),
                    PopupMenuItem(
                      enabled: false,
                      value: 'camera',
                      child: Text('Camera (Storage not set up)'),
                    ),
                    PopupMenuItem(
                      enabled: false,
                      value: 'gif',
                      child: Text('GIFs (Storage not set up)'),
                    ),
                    PopupMenuItem(
                      enabled: false,
                      value: 'sticker',
                      child: Text('Stickers (Storage not set up)'),
                    ),
                    PopupMenuItem(value: 'poll', child: Text('Poll')),
                  ],
                  icon: const Icon(Icons.add_circle_outline_rounded),
                ),
              ],
            ),
            Align(
              alignment: Alignment.centerRight,
              child: Text(
                '${content.length}/600',
                style: Theme.of(context).textTheme.labelSmall
                    ?.copyWith(color: colors.onSurfaceVariant),
              ),
            ),
            if (_showEmoji)
              Padding(
                padding: const EdgeInsets.only(top: 5),
                child: Wrap(
                  children: _emojis
                      .map(
                        (emoji) => IconButton(
                          visualDensity: VisualDensity.compact,
                          onPressed: () => _insertEmoji(emoji),
                          icon: Text(
                            emoji,
                            style: const TextStyle(fontSize: 21),
                          ),
                        ),
                      )
                      .toList(),
                ),
              ),
            const SizedBox(height: 9),
            FilledButton.icon(
              onPressed: _publishing || !_hasDraft || content.length > 600
                  ? null
                  : _publish,
              icon: _publishing
                  ? const SizedBox(
                      width: 18,
                      height: 18,
                      child: CircularProgressIndicator(strokeWidth: 2),
                    )
                  : const Icon(Icons.send_rounded, size: 18),
              label: Text(_publishing ? 'Posting…' : 'Share thread'),
              style: FilledButton.styleFrom(
                minimumSize: const Size.fromHeight(48),
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _PendingMedia {
  _PendingMedia({
    required this.file,
    required this.type,
    required this.contentType,
  });

  final XFile file;
  final String type;
  final String contentType;
  late final Future<Uint8List> bytes = file.readAsBytes();
}

class _MediaDraftStrip extends StatelessWidget {
  const _MediaDraftStrip({required this.media, this.onRemove});

  final List<_PendingMedia> media;
  final ValueChanged<int>? onRemove;

  @override
  Widget build(BuildContext context) {
    return SizedBox(
      height: 96,
      child: ListView.separated(
        scrollDirection: Axis.horizontal,
        padding: const EdgeInsets.symmetric(vertical: 8),
        itemCount: media.length,
        separatorBuilder: (_, _) => const SizedBox(width: 8),
        itemBuilder: (context, index) => Stack(
          children: [
            _DraftMediaTile(media: media[index]),
            if (onRemove != null)
              Positioned(
                right: 3,
                top: 3,
                child: IconButton.filledTonal(
                  visualDensity: VisualDensity.compact,
                  onPressed: () => onRemove!(index),
                  icon: const Icon(Icons.close_rounded, size: 15),
                ),
              ),
          ],
        ),
      ),
    );
  }
}

class _DraftMediaTile extends StatelessWidget {
  const _DraftMediaTile({required this.media});

  final _PendingMedia media;

  @override
  Widget build(BuildContext context) {
    return ClipRRect(
      borderRadius: BorderRadius.circular(12),
      child: SizedBox(
        width: 84,
        height: 80,
        child: media.type == 'video'
            ? const ColoredBox(
                color: Color(0xFF202824),
                child: Center(
                  child: Icon(
                    Icons.play_circle_outline_rounded,
                    color: Colors.white,
                    size: 34,
                  ),
                ),
              )
            : FutureBuilder<Uint8List>(
                future: media.bytes,
                builder: (context, snapshot) {
                  if (snapshot.hasError) {
                    return const ColoredBox(
                      color: Color(0xFFE9EFEC),
                      child: Icon(Icons.broken_image_outlined),
                    );
                  }
                  if (!snapshot.hasData) {
                    return const Center(
                      child: CircularProgressIndicator(strokeWidth: 2),
                    );
                  }
                  return Image.memory(
                    snapshot.data!,
                    fit: BoxFit.cover,
                    errorBuilder: (context, error, stackTrace) =>
                        const Icon(Icons.broken_image_outlined),
                  );
                },
              ),
      ),
    );
  }
}

class _DraftPreview extends StatelessWidget {
  const _DraftPreview({
    required this.content,
    required this.media,
    required this.poll,
  });

  final String content;
  final List<_PendingMedia> media;
  final ChatPoll? poll;

  @override
  Widget build(BuildContext context) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        if (content.trim().isNotEmpty) MarkdownText(data: content),
        if (media.isNotEmpty) ...[
          if (content.trim().isNotEmpty) const SizedBox(height: 10),
          _MediaDraftStrip(media: media),
        ],
        if (poll != null) ...[
          const SizedBox(height: 10),
          Text(
            poll!.question,
            style: const TextStyle(fontWeight: FontWeight.w700),
          ),
          for (final option in poll!.options)
            Padding(
              padding: const EdgeInsets.only(top: 6),
              child: OutlinedButton(
                onPressed: null,
                child: Align(
                  alignment: Alignment.centerLeft,
                  child: Text(option.text),
                ),
              ),
            ),
        ],
      ],
    );
  }
}

class _PollDraftFields extends StatelessWidget {
  const _PollDraftFields({
    required this.questionController,
    required this.optionControllers,
  });

  final TextEditingController questionController;
  final List<TextEditingController> optionControllers;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.only(top: 8),
      child: Column(
        children: [
          TextField(
            controller: questionController,
            maxLength: 180,
            decoration: const InputDecoration(
              labelText: 'Poll question',
              counterText: '',
            ),
          ),
          for (var index = 0; index < optionControllers.length; index++)
            Padding(
              padding: const EdgeInsets.only(top: 6),
              child: TextField(
                controller: optionControllers[index],
                maxLength: 80,
                decoration: InputDecoration(
                  labelText:
                      'Option ${index + 1}${index < 2 ? '' : ' (optional)'}',
                  counterText: '',
                ),
              ),
            ),
        ],
      ),
    );
  }
}

class _FormatButton extends StatelessWidget {
  const _FormatButton({
    required this.label,
    required this.tooltip,
    required this.onPressed,
    this.active = false,
    this.italic = false,
  });

  final String label;
  final String tooltip;
  final VoidCallback onPressed;
  final bool active;
  final bool italic;

  @override
  Widget build(BuildContext context) {
    return IconButton(
      tooltip: tooltip,
      visualDensity: VisualDensity.compact,
      onPressed: onPressed,
      style: IconButton.styleFrom(
        backgroundColor: active
            ? Theme.of(context).colorScheme.primaryContainer
            : null,
        foregroundColor: active ? Theme.of(context).colorScheme.primary : null,
      ),
      icon: Text(
        label,
        style: TextStyle(
          fontWeight: FontWeight.w800,
          fontStyle: italic ? FontStyle.italic : FontStyle.normal,
        ),
      ),
    );
  }
}
