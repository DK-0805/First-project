import 'package:material_ui/material_ui.dart';
import 'package:flutter/services.dart';

enum ComposerFormat { bold, italic, strike, code }

class RichComposerController extends TextEditingController {
  RichComposerController({super.text}) {
    _lastText = value.text;
    _formats = List.generate(value.text.length, (_) => <ComposerFormat>{});
    addListener(_synchronizeFormats);
  }

  static const _formatOrder = [
    ComposerFormat.bold,
    ComposerFormat.italic,
    ComposerFormat.strike,
    ComposerFormat.code,
  ];

  static const _markers = {
    ComposerFormat.bold: '**',
    ComposerFormat.italic: '*',
    ComposerFormat.strike: '~~',
    ComposerFormat.code: '`',
  };

  String _lastText = '';
  List<Set<ComposerFormat>> _formats = [];
  final Set<ComposerFormat> _typingFormats = {};
  bool _typingFormatsExplicit = false;
  bool _updatingFormatState = false;

  ({int start, int end, String query})? get activeMention {
    final selection = value.selection;
    if (!selection.isValid || !selection.isCollapsed) return null;
    final cursor = selection.extentOffset;
    if (cursor < 0 || cursor > text.length) return null;
    final prefix = text.substring(0, cursor);
    final match = RegExp(r'@([A-Za-z0-9._]{0,24})$').firstMatch(prefix);
    if (match == null) return null;
    return (start: match.start, end: cursor, query: match.group(1) ?? '');
  }

  bool replaceActiveMention(String username) {
    final mention = activeMention;
    if (mention == null) return false;
    final replacement = '@$username ';
    final updatedText = text.replaceRange(
      mention.start,
      mention.end,
      replacement,
    );
    value = TextEditingValue(
      text: updatedText,
      selection: TextSelection.collapsed(
        offset: mention.start + replacement.length,
      ),
    );
    return true;
  }

  bool isFormatActive(ComposerFormat format) {
    final selection = value.selection;
    if (!selection.isValid || selection.isCollapsed) {
      return _typingFormats.contains(format);
    }
    final start = selection.start.clamp(0, _formats.length);
    final end = selection.end.clamp(0, _formats.length);
    if (start == end) return _typingFormats.contains(format);
    return _formats
        .sublist(start, end)
        .every((formats) => formats.contains(format));
  }

  void toggleFormat(ComposerFormat format) {
    final selection = value.selection;
    final start = selection.isValid
        ? selection.start.clamp(0, text.length)
        : text.length;
    final end = selection.isValid
        ? selection.end.clamp(0, text.length)
        : text.length;

    if (start == end) {
      _typingFormatsExplicit = true;
      if (_typingFormats.contains(format)) {
        _typingFormats.remove(format);
      } else {
        if (format == ComposerFormat.code) {
          _typingFormats.clear();
        } else {
          _typingFormats.remove(ComposerFormat.code);
        }
        _typingFormats.add(format);
      }
    } else {
      _typingFormatsExplicit = false;
      final remove = _formats
          .sublist(start, end)
          .every((formats) => formats.contains(format));
      for (var index = start; index < end; index++) {
        if (remove) {
          _formats[index].remove(format);
        } else {
          if (format == ComposerFormat.code) {
            _formats[index].removeWhere(
              (activeFormat) => activeFormat != ComposerFormat.code,
            );
          } else {
            _formats[index].remove(ComposerFormat.code);
          }
          _formats[index].add(format);
        }
      }
    }
    _notifyFormatChange();
  }

  void toggleBlockPrefix(String prefix) {
    if (prefix != '• ' && prefix != '│ ') {
      throw ArgumentError.value(prefix, 'prefix', 'Unsupported block prefix');
    }

    final oldText = text;
    final selection = value.selection;
    final selectionStart = selection.isValid
        ? selection.start.clamp(0, oldText.length)
        : oldText.length;
    final selectionEnd = selection.isValid
        ? selection.end.clamp(0, oldText.length)
        : oldText.length;
    final lineStarts = <int>[0];
    for (var index = 0; index < oldText.length; index++) {
      if (oldText.codeUnitAt(index) == 10) lineStarts.add(index + 1);
    }
    final lineEnds = [
      for (var index = 0; index < lineStarts.length; index++)
        index + 1 < lineStarts.length
            ? lineStarts[index + 1] - 1
            : oldText.length,
    ];
    final selectedLines = <int>[];
    for (var index = 0; index < lineStarts.length; index++) {
      final selected = selectionStart == selectionEnd
          ? lineStarts[index] <= selectionStart &&
                selectionStart <= lineEnds[index]
          : lineStarts[index] < selectionEnd &&
                lineEnds[index] >= selectionStart;
      if (selected) selectedLines.add(index);
    }
    if (selectedLines.isEmpty) return;

    final allHavePrefix = selectedLines.every(
      (index) => oldText.startsWith(prefix, lineStarts[index]),
    );
    final otherPrefix = prefix == '• ' ? '│ ' : '• ';
    final output = StringBuffer();
    final updatedFormats = <Set<ComposerFormat>>[];
    final changes = <(int, int, int)>[];

    for (var index = 0; index < lineStarts.length; index++) {
      final lineStart = lineStarts[index];
      final lineEnd = lineEnds[index];
      final isSelected = selectedLines.contains(index);
      final hadPrefix = oldText.startsWith(prefix, lineStart);
      final hadOtherPrefix = oldText.startsWith(otherPrefix, lineStart);
      final oldPrefixLength = hadPrefix || hadOtherPrefix ? 2 : 0;
      final oldBodyStart = lineStart + oldPrefixLength;
      final body = oldText.substring(oldBodyStart, lineEnd);
      final oldMarker = oldText.substring(lineStart, oldBodyStart);
      final resultingPrefix = isSelected && allHavePrefix
          ? ''
          : isSelected
          ? prefix
          : oldMarker;
      final markerWasChanged = resultingPrefix != oldMarker;
      if (markerWasChanged) {
        changes.add((lineStart, oldPrefixLength, resultingPrefix.length));
      }

      output.write(resultingPrefix);
      for (
        var offset = lineStart;
        offset < lineStart + resultingPrefix.length;
        offset++
      ) {
        updatedFormats.add(<ComposerFormat>{});
      }
      output.write(body);
      for (var offset = oldBodyStart; offset < lineEnd; offset++) {
        updatedFormats.add(Set<ComposerFormat>.of(_formats[offset]));
      }
      if (lineEnd < oldText.length) {
        output.write('\n');
        updatedFormats.add(Set<ComposerFormat>.of(_formats[lineEnd]));
      }
    }

    int mapOffset(int offset) {
      var mapped = offset;
      for (final (position, removed, inserted) in changes) {
        if (offset > position && offset < position + removed) {
          return position + inserted;
        }
        if (offset > position || (offset == position && removed == 0)) {
          mapped += inserted - removed;
        }
      }
      return mapped.clamp(0, output.length);
    }

    _replaceTextAndFormats(
      output.toString(),
      updatedFormats,
      TextSelection(
        baseOffset: mapOffset(selection.baseOffset.clamp(0, oldText.length)),
        extentOffset: mapOffset(
          selection.extentOffset.clamp(0, oldText.length),
        ),
        isDirectional: selection.isDirectional,
      ),
    );
  }

  String toMarkdown() {
    final buffer = StringBuffer();
    final lines = text.split('\n');
    var offset = 0;
    for (var lineIndex = 0; lineIndex < lines.length; lineIndex++) {
      final line = lines[lineIndex];
      var bodyStart = offset;
      if (line.startsWith('• ')) {
        buffer.write('- ');
        bodyStart += 2;
      } else if (line.startsWith('│ ')) {
        buffer.write('> ');
        bodyStart += 2;
      }
      _writeFormattedText(
        buffer,
        line.substring(bodyStart - offset),
        bodyStart,
      );
      if (lineIndex != lines.length - 1) buffer.write('\n');
      offset += line.length + 1;
    }
    return buffer.toString();
  }

  void _writeFormattedText(StringBuffer buffer, String line, int offset) {
    var active = <ComposerFormat>{};
    for (var index = 0; index < line.length; index++) {
      final current = _formats[offset + index];
      for (final format in _formatOrder.reversed) {
        if (active.contains(format) && !current.contains(format)) {
          buffer.write(_markers[format]);
        }
      }
      for (final format in _formatOrder) {
        if (current.contains(format) && !active.contains(format)) {
          buffer.write(_markers[format]);
        }
      }
      buffer.write(line[index]);
      active = current;
    }
    for (final format in _formatOrder.reversed) {
      if (active.contains(format)) buffer.write(_markers[format]);
    }
  }

  void _synchronizeFormats() {
    if (_updatingFormatState) return;
    final currentText = text;
    if (currentText != _lastText) {
      var prefixLength = 0;
      final maxPrefix = currentText.length < _lastText.length
          ? currentText.length
          : _lastText.length;
      while (prefixLength < maxPrefix &&
          currentText.codeUnitAt(prefixLength) ==
              _lastText.codeUnitAt(prefixLength)) {
        prefixLength++;
      }

      var suffixLength = 0;
      final maxSuffix =
          _lastText.length - prefixLength < currentText.length - prefixLength
          ? _lastText.length - prefixLength
          : currentText.length - prefixLength;
      while (suffixLength < maxSuffix &&
          currentText.codeUnitAt(currentText.length - suffixLength - 1) ==
              _lastText.codeUnitAt(_lastText.length - suffixLength - 1)) {
        suffixLength++;
      }

      final insertedLength = currentText.length - prefixLength - suffixLength;
      final inheritedFormats = _typingFormatsExplicit
          ? Set<ComposerFormat>.of(_typingFormats)
          : _typingFormats.isNotEmpty
          ? Set<ComposerFormat>.of(_typingFormats)
          : prefixLength > 0 && _formats.isNotEmpty
          ? Set<ComposerFormat>.of(_formats[prefixLength - 1])
          : suffixLength > 0 && _formats.isNotEmpty
          ? Set<ComposerFormat>.of(_formats[_lastText.length - suffixLength])
          : <ComposerFormat>{};
      final updated = <Set<ComposerFormat>>[
        for (var index = 0; index < prefixLength; index++)
          Set<ComposerFormat>.of(_formats[index]),
        for (var index = 0; index < insertedLength; index++)
          Set<ComposerFormat>.of(inheritedFormats),
        for (var index = 0; index < suffixLength; index++)
          Set<ComposerFormat>.of(
            _formats[_lastText.length - suffixLength + index],
          ),
      ];
      _formats = updated;
      _lastText = currentText;
    }

    final selection = value.selection;
    if (selection.isValid && selection.isCollapsed && !_typingFormatsExplicit) {
      final caret = selection.extentOffset.clamp(0, _formats.length);
      _typingFormats
        ..clear()
        ..addAll(caret > 0 ? _formats[caret - 1] : const <ComposerFormat>{});
    }
  }

  void _notifyFormatChange() {
    _updatingFormatState = true;
    notifyListeners();
    _updatingFormatState = false;
  }

  void _replaceTextAndFormats(
    String updatedText,
    List<Set<ComposerFormat>> updatedFormats,
    TextSelection selection,
  ) {
    _lastText = updatedText;
    _formats = updatedFormats;
    _updatingFormatState = true;
    value = TextEditingValue(text: updatedText, selection: selection);
    _updatingFormatState = false;
    _synchronizeFormats();
  }

  TextStyle _styleFor(
    BuildContext context,
    TextStyle base,
    Set<ComposerFormat> formats,
  ) {
    var result = base;
    if (formats.contains(ComposerFormat.bold)) {
      result = result.copyWith(fontWeight: FontWeight.w800);
    }

    if (formats.contains(ComposerFormat.italic)) {
      result = result.copyWith(fontStyle: FontStyle.italic);
    }
    if (formats.contains(ComposerFormat.strike)) {
      result = result.copyWith(decoration: TextDecoration.lineThrough);
    }
    if (formats.contains(ComposerFormat.code)) {
      result = result.copyWith(
        fontFamily: 'monospace',
        backgroundColor: Theme.of(context).colorScheme.surfaceContainerHigh,
      );
    }
    return result;
  }

  @override
  TextSpan buildTextSpan({
    required BuildContext context,
    TextStyle? style,
    required bool withComposing,
  }) {
    if (text.isEmpty) return TextSpan(style: style, text: text);
    final baseStyle = style ?? const TextStyle();
    final spans = <InlineSpan>[];
    var start = 0;
    while (start < text.length) {
      final formats = _formats[start];
      final composing =
          withComposing &&
          value.composing.isValid &&
          start >= value.composing.start &&
          start < value.composing.end;
      var end = start + 1;
      while (end < text.length &&
          _formats[end].containsAll(formats) &&
          formats.containsAll(_formats[end]) &&
          (!withComposing ||
              !value.composing.isValid ||
              (end >= value.composing.start && end < value.composing.end) ==
                  composing)) {
        end++;
      }
      var segmentStyle = _styleFor(context, baseStyle, formats);
      if (composing) {
        segmentStyle = segmentStyle.copyWith(
          decoration: TextDecoration.underline,
        );
      }
      spans.add(
        TextSpan(text: text.substring(start, end), style: segmentStyle),
      );
      start = end;
    }
    return TextSpan(style: baseStyle, children: spans);
  }
}

class BlockContinuationFormatter extends TextInputFormatter {
  const BlockContinuationFormatter();

  @override
  TextEditingValue formatEditUpdate(
    TextEditingValue oldValue,
    TextEditingValue newValue,
  ) {
    final caret = newValue.selection.extentOffset;
    if (!oldValue.selection.isValid ||
        !oldValue.selection.isCollapsed ||
        !newValue.selection.isValid ||
        !newValue.selection.isCollapsed ||
        newValue.text.length != oldValue.text.length + 1 ||
        caret != oldValue.selection.extentOffset + 1 ||
        caret == 0 ||
        newValue.text.codeUnitAt(caret - 1) != 10) {
      return newValue;
    }

    final previousLineStart = newValue.text.lastIndexOf('\n', caret - 2) + 1;
    final previousLine = newValue.text.substring(previousLineStart, caret - 1);
    final prefix = previousLine.startsWith('• ')
        ? '• '
        : previousLine.startsWith('│ ')
        ? '│ '
        : null;
    if (prefix == null) return newValue;

    if (previousLine.substring(prefix.length).trim().isEmpty) {
      final text = newValue.text.replaceRange(
        previousLineStart,
        previousLineStart + prefix.length,
        '',
      );
      return TextEditingValue(
        text: text,
        selection: TextSelection.collapsed(offset: caret - prefix.length),
      );
    }

    final text = newValue.text.replaceRange(caret, caret, prefix);
    return TextEditingValue(
      text: text,
      selection: TextSelection.collapsed(offset: caret + prefix.length),
    );
  }
}
