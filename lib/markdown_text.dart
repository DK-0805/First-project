import 'package:flutter/gestures.dart';
import 'package:flutter/services.dart';
import 'package:material_ui/material_ui.dart';
import 'package:url_launcher/url_launcher.dart';

class MarkdownText extends StatefulWidget {
  const MarkdownText({
    required this.data,
    this.style,
    this.onMentionTap,
    super.key,
  });

  final String data;
  final TextStyle? style;
  final Future<void> Function(String username)? onMentionTap;

  @override
  State<MarkdownText> createState() => _MarkdownTextState();
}

class _MarkdownTextState extends State<MarkdownText> {
  final List<TapGestureRecognizer> _recognizers = [];

  @override
  void dispose() {
    _disposeRecognizers();
    super.dispose();
  }

  void _disposeRecognizers() {
    for (final recognizer in _recognizers) {
      recognizer.dispose();
    }
    _recognizers.clear();
  }

  List<InlineSpan> _inlineSpans(String text, TextStyle baseStyle) {
    const pattern =
        r'\[([^\]]+)\]\((https?:\/\/[^)]+)\)|\*\*(.+?)\*\*|~~(.+?)~~|`([^`]+)`|\*([^*]+)\*|(^|[\s(])#([A-Za-z0-9_]+)|(@[A-Za-z0-9._]{1,24})';
    final spans = <InlineSpan>[];
    var cursor = 0;
    for (final match in RegExp(pattern).allMatches(text)) {
      if (match.start > cursor) {
        spans.add(TextSpan(text: text.substring(cursor, match.start)));
      }
      if (match.group(1) != null && match.group(2) != null) {
        final uri = Uri.tryParse(match.group(2)!);
        final recognizer = TapGestureRecognizer()..onTap = () => _openLink(uri);
        _recognizers.add(recognizer);
        spans.add(
          TextSpan(
            text: match.group(1),
            style: TextStyle(
              color: Theme.of(context).colorScheme.primary,
              decoration: TextDecoration.underline,
            ),
            recognizer: recognizer,
          ),
        );
      } else if (match.group(3) != null) {
        spans.add(
          TextSpan(
            text: match.group(3),
            style: baseStyle.copyWith(fontWeight: FontWeight.w800),
          ),
        );
      } else if (match.group(4) != null) {
        spans.add(
          TextSpan(
            text: match.group(4),
            style: baseStyle.copyWith(decoration: TextDecoration.lineThrough),
          ),
        );
      } else if (match.group(5) != null) {
        spans.add(
          TextSpan(
            text: match.group(5),
            style: baseStyle.copyWith(
              fontFamily: 'monospace',
              backgroundColor: Theme.of(context)
                  .colorScheme
                  .surfaceContainerHigh,
            ),
          ),
        );
      } else if (match.group(6) != null) {
        spans.add(
          TextSpan(
            text: match.group(6),
            style: baseStyle.copyWith(fontStyle: FontStyle.italic),
          ),
        );
      } else if (match.group(9) != null || match.group(8) != null) {
        final mention = match.group(9);
        final tag = mention ?? '#${match.group(8)}';
        final isMention = tag.startsWith('@');
        final recognizer = isMention && widget.onMentionTap != null
            ? TapGestureRecognizer()
            : null;
        if (recognizer != null) {
          recognizer.onTap = () => widget.onMentionTap!(tag.substring(1));
          _recognizers.add(recognizer);
        }
        spans.add(
          TextSpan(
            text: '${mention == null ? match.group(7) ?? '' : ''}$tag',
            style: baseStyle.copyWith(
              color: Theme.of(context).colorScheme.primary,
            ),
            recognizer: recognizer,
          ),
        );
      }
      cursor = match.end;
    }
    if (cursor < text.length) spans.add(TextSpan(text: text.substring(cursor)));
    return spans;
  }

  Future<void> _openLink(Uri? uri) async {
    if (uri == null || !{'http', 'https'}.contains(uri.scheme)) return;
    try {
      final opened = await launchUrl(uri, mode: LaunchMode.externalApplication);
      if (!opened && mounted) {
        ScaffoldMessenger.maybeOf(context)?.showSnackBar(
          const SnackBar(content: Text('Could not open that link.')),
        );
      }
    } on PlatformException {
      if (mounted) {
        ScaffoldMessenger.maybeOf(context)?.showSnackBar(
          const SnackBar(content: Text('Could not open that link.')),
        );
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    _disposeRecognizers();
    final baseStyle = widget.style ?? Theme.of(context).textTheme.bodyLarge!;
    final spans = <InlineSpan>[];
    final lines = widget.data.split('\n');
    for (var index = 0; index < lines.length; index++) {
      final line = lines[index];
      if (line.startsWith('> ')) {
        spans.add(
          TextSpan(
            text: '│ ',
            style: baseStyle.copyWith(
              color: Theme.of(context).colorScheme.primary,
              fontWeight: FontWeight.w800,
            ),
          ),
        );
        spans.addAll(
          _inlineSpans(
            line.substring(2),
            baseStyle.copyWith(fontStyle: FontStyle.italic),
          ),
        );
      } else if (line.startsWith('- ') || line.startsWith('* ')) {
        spans.add(
          TextSpan(
            text: '• ',
            style: baseStyle.copyWith(fontWeight: FontWeight.w800),
          ),
        );
        spans.addAll(_inlineSpans(line.substring(2), baseStyle));
      } else {
        spans.addAll(_inlineSpans(line, baseStyle));
      }
      if (index != lines.length - 1) spans.add(const TextSpan(text: '\n'));
    }
    return Text.rich(
      TextSpan(style: baseStyle.copyWith(height: 1.48), children: spans),
    );
  }
}
