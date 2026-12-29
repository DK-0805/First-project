import 'package:chatledger_app/auth_screen.dart';
import 'package:chatledger_app/markdown_text.dart';
import 'package:chatledger_app/models.dart';
import 'package:chatledger_app/rich_composer_controller.dart';
import 'package:material_ui/material_ui.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  test('community admin roles preserve legacy owner access', () {
    final community = ChatCommunity.fromMap('community-1', {
      'name': 'Readers',
      'ownerUid': 'owner-1',
      'members': ['owner-1', 'admin-1', 'member-1'],
      'createdAtMs': 100,
      'adminUids': ['owner-1', 'admin-1'],
    });
    final legacyCommunity = ChatCommunity.fromMap('legacy-community', {
      'name': 'Legacy readers',
      'ownerUid': 'owner-1',
      'members': ['owner-1', 'member-1'],
      'createdAtMs': 100,
    });

    expect(community.isAdmin('admin-1'), isTrue);
    expect(community.isAdmin('member-1'), isFalse);
    expect(legacyCommunity.isAdmin('owner-1'), isTrue);
    expect(legacyCommunity.isAdmin('member-1'), isFalse);
  });

  testWidgets('welcome headline renders its line break', (tester) async {
    await tester.pumpWidget(
      MaterialApp(
        home: WelcomeScreen(
          onSignIn: () {},
          onSignUp: () {},
          darkMode: false,
          onToggleTheme: () {},
        ),
      ),
    );

    expect(find.text('Make room for\nbetter conversations.'), findsOneWidget);
    expect(find.text(r'Make room for\nbetter conversations.'), findsNothing);
  });

  test('composer applies inline styles while keeping text plain', () {
    final controller = RichComposerController(text: 'bold text');
    controller.selection = const TextSelection(baseOffset: 0, extentOffset: 4);

    controller.toggleFormat(ComposerFormat.bold);

    expect(controller.text, 'bold text');
    expect(controller.toMarkdown(), '**bold** text');

    controller.dispose();
  });

  test('composer replaces the active mention at the cursor', () {
    final controller = RichComposerController(text: 'Hello @ali');
    controller.selection = const TextSelection.collapsed(offset: 10);

    expect(controller.activeMention?.query, 'ali');
    expect(controller.replaceActiveMention('alice'), isTrue);
    expect(controller.text, 'Hello @alice ');
    expect(controller.selection.extentOffset, 13);
    expect(controller.activeMention, isNull);

    controller.dispose();
  });

  test('composer detects a mention immediately after ordinary text', () {
    final controller = RichComposerController(text: 'HELLO@ali');
    controller.selection = const TextSelection.collapsed(offset: 9);

    expect(controller.activeMention?.query, 'ali');
    expect(controller.replaceActiveMention('alice'), isTrue);
    expect(controller.text, 'HELLO@alice ');

    controller.dispose();
  });

  testWidgets('MarkdownText links mentions immediately after ordinary text', (
    tester,
  ) async {
    await tester.pumpWidget(
      MaterialApp(
        home: Scaffold(
          body: MarkdownText(data: 'HELLO@alice', onMentionTap: (_) async {}),
        ),
      ),
    );

    final richText = tester
        .widgetList<RichText>(find.byType(RichText))
        .firstWhere((item) => item.text.toPlainText() == 'HELLO@alice');
    TextSpan? findMention(InlineSpan span) {
      if (span is! TextSpan) return null;
      if (span.text == '@alice') return span;
      for (final child in span.children ?? const <InlineSpan>[]) {
        final found = findMention(child);
        if (found != null) return found;
      }
      return null;
    }

    final mention = findMention(richText.text);
    expect(mention?.recognizer, isNotNull);
  });

  test('inline code overrides other inline styles', () {
    final controller = RichComposerController(text: 'code');
    controller.selection = const TextSelection(baseOffset: 0, extentOffset: 4);
    controller.toggleFormat(ComposerFormat.bold);
    controller.toggleFormat(ComposerFormat.code);

    expect(controller.toMarkdown(), '`code`');

    controller.dispose();
  });

  test('inline code stays active across cursor moves until toggled off', () {
    final controller = RichComposerController(text: 'abc');
    controller.selection = const TextSelection.collapsed(offset: 3);
    controller.toggleFormat(ComposerFormat.code);
    controller.selection = const TextSelection.collapsed(offset: 1);
    expect(controller.isFormatActive(ComposerFormat.code), isTrue);

    controller.value = const TextEditingValue(
      text: 'aXbc',
      selection: TextSelection.collapsed(offset: 2),
    );
    expect(controller.toMarkdown(), 'a`X`bc');

    controller.toggleFormat(ComposerFormat.code);
    expect(controller.isFormatActive(ComposerFormat.code), isFalse);
    controller.value = const TextEditingValue(
      text: 'aXYbc',
      selection: TextSelection.collapsed(offset: 3),
    );
    expect(controller.toMarkdown(), 'a`X`Ybc');

    controller.dispose();
  });

  test('bullet and quote buttons toggle Markdown block formatting', () {
    final controller = RichComposerController(text: 'first\nsecond');
    controller.selection = const TextSelection(baseOffset: 0, extentOffset: 12);
    controller.toggleBlockPrefix('• ');

    expect(controller.text, '• first\n• second');
    expect(controller.toMarkdown(), '- first\n- second');

    controller.toggleBlockPrefix('• ');
    expect(controller.text, 'first\nsecond');

    controller.selection = const TextSelection.collapsed(offset: 2);
    controller.toggleBlockPrefix('│ ');
    expect(controller.text, '│ first\nsecond');
    expect(controller.toMarkdown(), '> first\nsecond');

    controller.dispose();
  });

  test('block buttons format the current line and switch block type', () {
    final controller = RichComposerController(text: 'a quote');
    controller.selection = const TextSelection.collapsed(offset: 4);
    controller.toggleBlockPrefix('│ ');

    expect(controller.text, '│ a quote');
    expect(controller.toMarkdown(), '> a quote');

    controller.toggleBlockPrefix('• ');
    expect(controller.text, '• a quote');
    expect(controller.toMarkdown(), '- a quote');

    controller.dispose();
  });

  test('Enter continues nonempty blocks and exits an empty block', () {
    const formatter = BlockContinuationFormatter();
    final continued = formatter.formatEditUpdate(
      const TextEditingValue(
        text: '• item',
        selection: TextSelection.collapsed(offset: 6),
      ),
      const TextEditingValue(
        text: '• item\n',
        selection: TextSelection.collapsed(offset: 7),
      ),
    );
    expect(continued.text, '• item\n• ');
    expect(continued.selection.extentOffset, 9);

    final exited = formatter.formatEditUpdate(
      const TextEditingValue(
        text: '│ ',
        selection: TextSelection.collapsed(offset: 2),
      ),
      const TextEditingValue(
        text: '│ \n',
        selection: TextSelection.collapsed(offset: 3),
      ),
    );
    expect(exited.text, '\n');
    expect(exited.selection.extentOffset, 1);
  });

  testWidgets('formatted characters receive styling in the editor span', (
    tester,
  ) async {
    final controller = RichComposerController(text: 'bold text');
    controller.selection = const TextSelection(baseOffset: 0, extentOffset: 4);
    controller.toggleFormat(ComposerFormat.bold);
    late TextSpan editorSpan;

    await tester.pumpWidget(
      MaterialApp(
        home: Scaffold(
          body: Builder(
            builder: (context) {
              editorSpan = controller.buildTextSpan(
                context: context,
                style: const TextStyle(),
                withComposing: false,
              );
              return TextField(controller: controller);
            },
          ),
        ),
      ),
    );

    final boldSpan = editorSpan.children!.first as TextSpan;
    expect(boldSpan.text, 'bold');
    expect(boldSpan.style!.fontWeight, FontWeight.w800);
    expect(controller.text, 'bold text');

    controller.dispose();
  });

  testWidgets('Markdown preview renders code, bullets, and quotes', (
    tester,
  ) async {
    await tester.pumpWidget(
      const MaterialApp(
        home: Scaffold(body: MarkdownText(data: '- item\n> quote\n`code`')),
      ),
    );

    final rendered = tester.widget<Text>(find.byType(Text));
    expect(rendered.textSpan!.toPlainText(), '• item\n│ quote\ncode');

    TextSpan? findCodeSpan(InlineSpan span) {
      if (span is TextSpan && span.text == 'code') return span;
      if (span is TextSpan) {
        for (final child in span.children ?? const <InlineSpan>[]) {
          final match = findCodeSpan(child);
          if (match != null) return match;
        }
      }
      return null;
    }

    expect(findCodeSpan(rendered.textSpan!)!.style!.fontFamily, 'monospace');
  });

  test('composer keeps a formatting toggle active for newly typed text', () {
    final controller = RichComposerController();
    controller.toggleFormat(ComposerFormat.italic);
    controller.value = const TextEditingValue(
      text: 'live formatting',
      selection: TextSelection.collapsed(offset: 15),
    );

    expect(controller.text, 'live formatting');
    expect(controller.toMarkdown(), '*live formatting*');

    controller.dispose();
  });

  test('reads posts and comments in the website Firestore format', () {
    final post = ChatPost.fromMap('post-1', {
      'authorUid': 'member-1',
      'authorName': 'Avery',
      'authorPhoto': '',
      'content': '**Hello** from ChatLedger',
      'createdAtMs': 1730000000000,
      'likes': ['member-2'],
      'saves': ['member-3'],
      'comments': [
        {
          'id': 'comment-1',
          'authorUid': 'member-2',
          'authorName': 'Sam',
          'text': 'Welcome!',
          'createdAtMs': 1730000001000,
          'likes': ['member-1'],
        },
      ],
    }, communityId: 'community-1');

    expect(post.id, 'post-1');
    expect(post.authorUid, 'member-1');
    expect(post.content, '**Hello** from ChatLedger');
    expect(post.likes, ['member-2']);
    expect(post.saves, ['member-3']);
    expect(post.communityId, 'community-1');
    expect(post.comments.single.authorName, 'Sam');
    expect(post.comments.single.likes, ['member-1']);
  });

  test('identifies seeded examples without hiding member posts', () {
    final seed = ChatPost.fromMap('seed-post-1', {
      'authorUid': 'seed-member',
      'content': 'Example content',
      'createdAtMs': 1000,
    });
    final memberPost = ChatPost.fromMap('member-post-1', {
      'authorUid': 'member-1',
      'content': 'A real post',
      'createdAtMs': 2000,
    });
    final flaggedSample = ChatPost.fromMap('sample-post-1', {
      'authorUid': 'seed-member',
      'isExample': true,
      'content': 'Example content',
      'createdAtMs': 3000,
    });

    expect(seed.isSeededExample, isTrue);
    expect(memberPost.isSeededExample, isFalse);
    expect(flaggedSample.isSeededExample, isTrue);
  });

  test('accepts older website comments without a likes field', () {
    final post = ChatPost.fromMap('post-2', {
      'comments': [
        {
          'id': 'comment-2',
          'authorUid': 'member-2',
          'authorName': 'Sam',
          'text': 'An older reply',
          'createdAtMs': 1730000001000,
        },
      ],
    });

    expect(post.comments.single.text, 'An older reply');
    expect(post.comments.single.likes, isEmpty);
  });

  test('story expires at its 24-hour boundary', () {
    final story = ChatStory.fromMap('story-1', {
      'authorUid': 'member-1',
      'authorName': 'Avery',
      'text': 'A temporary update',
      'createdAtMs': 1000,
      'expiresAtMs': 86401000,
    });

    expect(story.id, 'story-1');
    expect(story.isActiveAt(86400999), isTrue);
    expect(story.isActiveAt(86401000), isFalse);
  });

  test('story tracks seen users independently', () {
    final story = ChatStory.fromMap('story-1', {
      'authorUid': 'author-1',
      'seenBy': ['viewer-1'],
    });

    expect(story.seenBy, ['viewer-1']);
    expect(story.seenBy.contains('viewer-2'), isFalse);
  });

  test('round-trips media, polls, reposts, and archive state in website-compatible post data', () {
    final post = ChatPost.fromMap('post-media', {
      'authorUid': 'member-1',
      'content': 'Question for everyone',
      'createdAtMs': 1730000000000,
      'reposts': ['member-2'],
      'archivedBy': ['member-1'],
      'media': [
        {
          'url': 'https://example.com/photo.jpg',
          'type': 'image',
          'storagePath': 'social-media/member-1/post-media/photo.jpg',
          'fileName': 'photo.jpg',
          'contentType': 'image/jpeg',
        },
      ],
      'poll': {
        'question': 'Which option?',
        'options': [
          {
            'id': 'option-1',
            'text': 'First',
            'voters': ['member-3'],
          },
          {'id': 'option-2', 'text': 'Second', 'voters': []},
        ],
        'endsAtMs': 1730600000000,
      },
    });

    final restored = ChatPost.fromMap('post-media', post.toMap());
    expect(restored.reposts, ['member-2']);
    expect(restored.archivedBy, ['member-1']);
    expect(restored.media.single.storagePath, contains('post-media'));
    expect(restored.poll!.question, 'Which option?');
    expect(restored.poll!.totalVotes, 1);
    expect(restored.poll!.options.first.voters, ['member-3']);
  });

  test('reads shared conversation metadata and per-user unread counts', () {
    final conversation = ChatConversation.fromMap('member-a__member-b', {
      'participants': ['member-a', 'member-b'],
      'participantNames': {'member-a': 'Avery', 'member-b': 'Sam'},
      'participantPhotos': {
        'member-a': '',
        'member-b': 'https://example.com/sam.png',
      },
      'createdAtMs': 1000,
      'updatedAtMs': 2000,
      'lastMessageText': 'Hello',
      'lastMessageAtMs': 2000,
      'lastSenderUid': 'member-a',
      'unreadCounts': {'member-a': 0, 'member-b': 2},
      'lastReadAtMs': {'member-a': 2000, 'member-b': 1000},
    });

    expect(conversation.otherUid('member-a'), 'member-b');
    expect(conversation.participantNames['member-b'], 'Sam');
    expect(conversation.unreadCount('member-b'), 2);
    expect(conversation.unreadCount('member-a'), 0);
  });

  test('reads direct messages in the shared Firestore format', () {
    final message = ChatMessage.fromMap('message-1', {
      'senderUid': 'member-a',
      'senderName': 'Avery',
      'senderPhoto': '',
      'text': 'Hello there',
      'createdAtMs': 1730000000000,
    });

    expect(message.senderUid, 'member-a');
    expect(message.senderName, 'Avery');
    expect(message.text, 'Hello there');
    expect(message.createdAtMs, 1730000000000);
  });
}
