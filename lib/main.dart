import 'dart:async';

import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:firebase_core/firebase_core.dart';
import 'package:flutter_svg/flutter_svg.dart';
import 'package:material_ui/material_ui.dart';

import 'auth_screen.dart';
import 'chatledger_repository.dart';
import 'composer_sheet.dart';
import 'design_system.dart';
import 'firebase_options.dart';
import 'models.dart';
import 'post_widgets.dart';
import 'push_notifications.dart';
import 'screens.dart';

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  Object? startupError;
  try {
    await Firebase.initializeApp(
      options: DefaultFirebaseOptions.currentPlatform,
    );
  } catch (error) {
    startupError = error;
  }
  runApp(ChatLedgerApp(startupError: startupError));
}

class ChatLedgerApp extends StatefulWidget {
  const ChatLedgerApp({super.key, this.startupError});

  final Object? startupError;

  @override
  State<ChatLedgerApp> createState() => _ChatLedgerAppState();
}

class _ChatLedgerAppState extends State<ChatLedgerApp> {
  bool _darkMode = false;
  late Object? _startupError = widget.startupError;

  Future<void> _retryInitialization() async {
    try {
      await Firebase.initializeApp(
        options: DefaultFirebaseOptions.currentPlatform,
      );
      if (mounted) setState(() => _startupError = null);
    } catch (error) {
      debugPrint('Firebase initialization failed: $error');
      if (mounted) setState(() => _startupError = error);
    }
  }

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      title: 'ChatLedger',
      debugShowCheckedModeBanner: false,
      theme: ChatLedgerDesign.theme(darkMode: _darkMode),
      home: _startupError == null
          ? _AuthGate(
              darkMode: _darkMode,
              onToggleTheme: () => setState(() => _darkMode = !_darkMode),
            )
          : _StartupError(onRetry: _retryInitialization),
    );
  }
}

class _StartupError extends StatelessWidget {
  const _StartupError({required this.onRetry});

  final VoidCallback onRetry;

  @override
  Widget build(BuildContext context) {
    final colors = Theme.of(context).colorScheme;
    return Scaffold(
      body: Center(
        child: Padding(
          padding: const EdgeInsets.all(28),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              Icon(Icons.cloud_off_rounded, size: 52, color: colors.primary),
              const SizedBox(height: 16),
              Text(
                'ChatLedger couldn’t connect',
                style: Theme.of(context).textTheme.titleLarge,
              ),
              const SizedBox(height: 8),
              const Text(
                'Check your connection, then close and reopen the app.',
                textAlign: TextAlign.center,
              ),
              const SizedBox(height: 18),
              FilledButton(onPressed: onRetry, child: const Text('Try again')),
            ],
          ),
        ),
      ),
    );
  }
}

class _AuthGate extends StatefulWidget {
  const _AuthGate({required this.darkMode, required this.onToggleTheme});

  final bool darkMode;
  final VoidCallback onToggleTheme;

  @override
  State<_AuthGate> createState() => _AuthGateState();
}

class _AuthGateState extends State<_AuthGate> {
  bool _showAuth = false;
  bool _initialSignUp = false;

  @override
  Widget build(BuildContext context) {
    return StreamBuilder<User?>(
      stream: FirebaseAuth.instance.authStateChanges(),
      builder: (context, snapshot) {
        if (snapshot.connectionState == ConnectionState.waiting) {
          return const Scaffold(
            body: Center(child: CircularProgressIndicator()),
          );
        }
        final user = snapshot.data;
        if (user == null) {
          if (!_showAuth) {
            return WelcomeScreen(
              darkMode: widget.darkMode,
              onToggleTheme: widget.onToggleTheme,
              onSignIn: () => setState(() {
                _showAuth = true;
                _initialSignUp = false;
              }),
              onSignUp: () => setState(() {
                _showAuth = true;
                _initialSignUp = true;
              }),
            );
          }
          return AuthScreen(
            repository: ChatLedgerRepository(FirebaseFirestore.instance),
            darkMode: widget.darkMode,
            onToggleTheme: widget.onToggleTheme,
            initialSignUp: _initialSignUp,
            onBack: () => setState(() => _showAuth = false),
          );
        }
        return HomeShell(
          user: user,
          repository: ChatLedgerRepository(FirebaseFirestore.instance),
          darkMode: widget.darkMode,
          onToggleTheme: widget.onToggleTheme,
        );
      },
    );
  }
}

class HomeShell extends StatefulWidget {
  const HomeShell({
    required this.user,
    required this.repository,
    required this.darkMode,
    required this.onToggleTheme,
    super.key,
  });

  final User user;
  final ChatLedgerRepository repository;
  final bool darkMode;
  final VoidCallback onToggleTheme;

  @override
  State<HomeShell> createState() => _HomeShellState();
}

class _HomeShellState extends State<HomeShell> {
  int _index = 0;
  final PageController _pageController = PageController();
  final Set<String> _recentlyPublishedPostKeys = {};

  @override
  void initState() {
    super.initState();
    PushNotificationService.instance.messageOpenCount.addListener(
      _openMessagesFromNotification,
    );
    unawaited(
      PushNotificationService.instance
          .initialize(uid: widget.user.uid, repository: widget.repository)
          .catchError((Object error) {
            debugPrint('Could not initialize push notifications: $error');
          }),
    );
  }

  void _openMessagesFromNotification() => _selectPage(1);

  void _openProfile(String uid) {
    Navigator.of(context).push(
      MaterialPageRoute<void>(
        builder: (_) => Scaffold(
          appBar: AppBar(title: const Text('Profile')),
          body: ResponsiveContent(
            child: ProfileScreen(
              uid: uid,
              currentUser: widget.user,
              repository: widget.repository,
              onOpenProfile: _openProfile,
              onOpenMessage: _openMessage,
              darkMode: widget.darkMode,
              onToggleTheme: widget.onToggleTheme,
            ),
          ),
        ),
      ),
    );
  }

  Future<void> _openMessage(String uid) async {
    try {
      final profiles = await widget.repository.watchProfiles().first;
      ChatProfile? otherUser;
      ChatProfile? currentProfile;
      for (final profile in profiles) {
        if (profile.uid == uid) {
          otherUser = profile;
        }
        if (profile.uid == widget.user.uid) currentProfile = profile;
      }
      if (otherUser == null) {
        throw StateError('This profile is no longer available.');
      }
      final targetUser = otherUser;
      final currentUser =
          currentProfile ??
          ChatProfile(
            uid: widget.user.uid,
            displayName: widget.user.displayName ?? 'Member',
            photoURL: widget.user.photoURL ?? '',
          );
      final conversationId = await widget.repository.createOrGetConversation(
        currentUser: currentUser,
        otherUser: targetUser,
      );
      if (!mounted) return;
      _selectPage(1);
      Navigator.of(context).push(
        MaterialPageRoute<void>(
          builder: (_) => MessageThreadScreen(
            user: widget.user,
            otherUser: targetUser,
            conversationId: conversationId,
            repository: widget.repository,
            onOpenProfile: _openProfile,
          ),
        ),
      );
    } catch (error) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Could not open this conversation: $error')),
        );
      }
    }
  }

  void _selectPage(int index) {
    setState(() => _index = index);
    if (_pageController.hasClients && _pageController.page?.round() != index) {
      _pageController.animateToPage(
        index,
        duration: const Duration(milliseconds: 220),
        curve: Curves.easeOut,
      );
    }
  }

  void _selectDestination(int index) {
    if (index == 2) {
      _selectPage(2);
      _openComposer();
      return;
    }
    _selectPage(index);
  }

  Widget _buildPage(int index) {
    switch (index) {
      case 0:
        return FeedScreen(
          user: widget.user,
          repository: widget.repository,
          onOpenProfile: _openProfile,
          onCreatePost: _openComposer,
          recentlyPublishedPostKeys: _recentlyPublishedPostKeys,
        );
      case 1:
        return MessagesScreen(
          user: widget.user,
          repository: widget.repository,
          onOpenProfile: _openProfile,
          onOpenMessage: _openMessage,
        );
      case 2:
        return Center(
          child: FilledButton.icon(
            onPressed: () => _openComposer(),
            icon: const Icon(Icons.add_rounded),
            label: const Text('Create a post'),
          ),
        );
      case 3:
        return ActivityScreen(
          user: widget.user,
          repository: widget.repository,
          onOpenProfile: _openProfile,
          embedded: true,
        );
      case 4:
        return ProfileScreen(
          uid: widget.user.uid,
          currentUser: widget.user,
          repository: widget.repository,
          onOpenProfile: _openProfile,
          onOpenMessage: _openMessage,
          darkMode: widget.darkMode,
          onToggleTheme: widget.onToggleTheme,
        );
      default:
        return const SizedBox.shrink();
    }
  }

  void _openComposer() {
    showComposeSheet(
      context: context,
      repository: widget.repository,
      user: widget.user,
      onPublished: (postId) {
        _recentlyPublishedPostKeys.add('posts/$postId');
        _selectPage(0);
      },
    );
  }

  void _openCommunities() {
    Navigator.of(context).push(
      MaterialPageRoute<void>(
        builder: (_) => Scaffold(
          appBar: AppBar(title: const Text('Communities')),
          body: ResponsiveContent(
            maxWidth: 920,
            child: CommunitiesScreen(
              user: widget.user,
              repository: widget.repository,
              onOpenProfile: _openProfile,
            ),
          ),
        ),
      ),
    );
  }

  void _openSearch() {
    Navigator.of(context).push(
      MaterialPageRoute<void>(
        builder: (_) => Scaffold(
          appBar: AppBar(title: const Text('Search')),
          body: ResponsiveContent(
            maxWidth: 920,
            child: SearchScreen(
              user: widget.user,
              repository: widget.repository,
              onOpenProfile: _openProfile,
            ),
          ),
        ),
      ),
    );
  }

  void _openSettings() {
    Navigator.of(context).push(
      MaterialPageRoute<void>(
        builder: (_) => ProfileSettingsScreen(
          user: widget.user,
          repository: widget.repository,
          onOpenProfile: _openProfile,
          darkMode: widget.darkMode,
          onToggleTheme: widget.onToggleTheme,
        ),
      ),
    );
  }

  @override
  void dispose() {
    PushNotificationService.instance.messageOpenCount.removeListener(
      _openMessagesFromNotification,
    );
    _pageController.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final wide = MediaQuery.sizeOf(context).width >= 820;
    final pageView = PageView.builder(
      controller: _pageController,
      itemCount: 5,
      onPageChanged: (index) => setState(() => _index = index),
      itemBuilder: (context, index) => _buildPage(index),
    );
    return Scaffold(
      appBar: AppBar(
        title: const _Brand(),
        actions: [
          IconButton(
            tooltip: 'Communities',
            onPressed: _openCommunities,
            icon: const _ChatLedgerGlyph(name: 'community'),
          ),
          IconButton(
            tooltip: 'Search',
            onPressed: _openSearch,
            icon: const Icon(Icons.search_rounded),
          ),
          PopupMenuButton<String>(
            tooltip: 'Account options',
            onSelected: (value) async {
              if (value == 'signout') {
                final messenger = ScaffoldMessenger.of(context);
                try {
                  await PushNotificationService.instance.disable(
                    uid: widget.user.uid,
                    repository: widget.repository,
                  );
                } catch (error) {
                  if (mounted) {
                    messenger.showSnackBar(
                      SnackBar(
                        content: Text(
                          'Could not unregister push notifications: $error',
                        ),
                      ),
                    );
                  }
                }
                await FirebaseAuth.instance.signOut();
              } else if (value == 'profile') {
                _selectPage(4);
              } else if (value == 'activity') {
                _selectPage(3);
              } else if (value == 'settings') {
                _openSettings();
              }
            },
            itemBuilder: (context) => const [
              PopupMenuItem(value: 'profile', child: Text('My profile')),
              PopupMenuItem(value: 'activity', child: Text('Activity')),
              PopupMenuItem(value: 'settings', child: Text('Settings')),
              PopupMenuItem(value: 'signout', child: Text('Sign out')),
            ],
            child: Padding(
              padding: const EdgeInsets.symmetric(horizontal: 14),
              child: UserAvatar(
                name: widget.user.displayName ?? 'Member',
                photoURL: widget.user.photoURL,
                radius: 17,
              ),
            ),
          ),
        ],
      ),
      body: wide
          ? Row(
              children: [
                NavigationRail(
                  selectedIndex: _index,
                  onDestinationSelected: _selectDestination,
                  labelType: NavigationRailLabelType.all,
                  groupAlignment: -.55,
                  destinations: [
                    NavigationRailDestination(
                      icon: const _ChatLedgerGlyph(name: 'home'),
                      selectedIcon: _ChatLedgerGlyph(
                        name: 'home',
                        color: Theme.of(context).colorScheme.primary,
                      ),
                      label: const Text('Home'),
                    ),
                    NavigationRailDestination(
                      icon: const _ChatLedgerGlyph(name: 'chat'),
                      selectedIcon: _ChatLedgerGlyph(
                        name: 'chat',
                        color: Theme.of(context).colorScheme.primary,
                      ),
                      label: const Text('Messages'),
                    ),
                    NavigationRailDestination(
                      icon: Icon(
                        Icons.add_rounded,
                        color: Theme.of(context).colorScheme.onPrimary,
                      ),
                      selectedIcon: Icon(
                        Icons.add_rounded,
                        color: Theme.of(context).colorScheme.onPrimary,
                      ),
                      label: const Text('Post'),
                    ),
                    NavigationRailDestination(
                      icon: const _ChatLedgerGlyph(name: 'heart'),
                      selectedIcon: _ChatLedgerGlyph(
                        name: 'heart',
                        color: Theme.of(context).colorScheme.primary,
                      ),
                      label: const Text('Activity'),
                    ),
                    NavigationRailDestination(
                      icon: const _ChatLedgerGlyph(name: 'user'),
                      selectedIcon: _ChatLedgerGlyph(
                        name: 'user',
                        color: Theme.of(context).colorScheme.primary,
                      ),
                      label: const Text('Profile'),
                    ),
                  ],
                ),
                const VerticalDivider(width: 1),
                Expanded(
                  child: Center(child: ResponsiveContent(child: pageView)),
                ),
              ],
            )
          : ResponsiveContent(child: pageView),
      bottomNavigationBar: wide
          ? null
          : NavigationBar(
              labelBehavior:
                  NavigationDestinationLabelBehavior.onlyShowSelected,
              selectedIndex: _index,
              onDestinationSelected: _selectDestination,
              destinations: [
                NavigationDestination(
                  icon: _ChatLedgerGlyph(
                    name: 'home',
                    color: Theme.of(context).colorScheme.onSurfaceVariant,
                  ),
                  selectedIcon: _ChatLedgerGlyph(
                    name: 'home',
                    color: Theme.of(context).colorScheme.primary,
                  ),
                  label: 'Home',
                ),
                NavigationDestination(
                  icon: _UnreadMessagesIcon(
                    uid: widget.user.uid,
                    repository: widget.repository,
                  ),
                  selectedIcon: _UnreadMessagesIcon(
                    uid: widget.user.uid,
                    repository: widget.repository,
                    selected: true,
                  ),
                  label: 'Messages',
                ),
                NavigationDestination(
                  icon: Container(
                    width: 44,
                    height: 44,
                    decoration: BoxDecoration(
                      color: Theme.of(context).colorScheme.primary,
                      shape: BoxShape.circle,
                    ),
                    child: _ChatLedgerGlyph(
                      name: 'plus',
                      size: 30,
                      color: Theme.of(context).colorScheme.onPrimary,
                    ),
                  ),
                  selectedIcon: Container(
                    width: 44,
                    height: 44,
                    decoration: BoxDecoration(
                      color: Theme.of(context).colorScheme.primary,
                      shape: BoxShape.circle,
                    ),
                    child: _ChatLedgerGlyph(
                      name: 'plus',
                      size: 30,
                      color: Theme.of(context).colorScheme.onPrimary,
                    ),
                  ),
                  label: 'Post',
                ),
                NavigationDestination(
                  icon: _UnreadActivityIcon(
                    uid: widget.user.uid,
                    repository: widget.repository,
                  ),
                  selectedIcon: _UnreadActivityIcon(
                    uid: widget.user.uid,
                    repository: widget.repository,
                    selected: true,
                  ),
                  label: 'Activity',
                ),
                NavigationDestination(
                  icon: _ChatLedgerGlyph(
                    name: 'user',
                    color: Theme.of(context).colorScheme.onSurfaceVariant,
                  ),
                  selectedIcon: _ChatLedgerGlyph(
                    name: 'user',
                    color: Theme.of(context).colorScheme.primary,
                  ),
                  label: 'Profile',
                ),
              ],
            ),
    );
  }
}

class _UnreadMessagesIcon extends StatelessWidget {
  const _UnreadMessagesIcon({
    required this.uid,
    required this.repository,
    this.selected = false,
  });

  final String uid;
  final ChatLedgerRepository repository;
  final bool selected;

  @override
  Widget build(BuildContext context) {
    return StreamBuilder<List<ChatConversation>>(
      stream: repository.watchConversations(uid),
      builder: (context, snapshot) {
        final hasUnread =
            snapshot.data?.any(
              (conversation) => conversation.unreadCount(uid) > 0,
            ) ??
            false;
        return _UnreadDotIcon(
          icon: _ChatLedgerGlyph(
            name: 'chat',
            color: selected
                ? Theme.of(context).colorScheme.primary
                : Theme.of(context).colorScheme.onSurfaceVariant,
          ),
          hasUnread: hasUnread,
        );
      },
    );
  }
}

class _UnreadActivityIcon extends StatelessWidget {
  const _UnreadActivityIcon({
    required this.uid,
    required this.repository,
    this.selected = false,
  });

  final String uid;
  final ChatLedgerRepository repository;
  final bool selected;

  @override
  Widget build(BuildContext context) {
    return StreamBuilder<List<Map<String, dynamic>>>(
      stream: repository.watchNotifications(uid),
      builder: (context, snapshot) {
        final hasUnread =
            snapshot.data?.any(
              (notification) => notification['read'] != true,
            ) ??
            false;
        return _UnreadDotIcon(
          icon: _ChatLedgerGlyph(
            name: 'heart',
            color: selected
                ? Theme.of(context).colorScheme.primary
                : Theme.of(context).colorScheme.onSurfaceVariant,
          ),
          hasUnread: hasUnread,
        );
      },
    );
  }
}

class _UnreadDotIcon extends StatelessWidget {
  const _UnreadDotIcon({required this.icon, required this.hasUnread});

  final Widget icon;
  final bool hasUnread;

  @override
  Widget build(BuildContext context) {
    return Stack(
      clipBehavior: Clip.none,
      children: [
        icon,
        if (hasUnread)
          Positioned(
            top: -1,
            right: -2,
            child: Container(
              width: 9,
              height: 9,
              decoration: BoxDecoration(
                color: Theme.of(context).colorScheme.error,
                shape: BoxShape.circle,
                border: Border.all(
                  color: Theme.of(context).colorScheme.surface,
                  width: 1.5,
                ),
              ),
            ),
          ),
      ],
    );
  }
}

class _ChatLedgerGlyph extends StatelessWidget {
  const _ChatLedgerGlyph({required this.name, this.size = 24, this.color});

  final String name;
  final double size;
  final Color? color;

  static const _paths = {
    'home': '<path d="M3 11l9-8 9 8M5 10v10h14V10"/>',
    'chat': '<path d="M21 12a8 8 0 01-8 8H4l2-3a8 8 0 1115-5z"/>',
    'plus': '<path d="M12 5v14M5 12h14"/>',
    'heart': '<path d="M12 21C5 16 3 12 3 8.500a4.500 4.500 0 019-1 4.500 4.500 0 019 1c0 3.500-2 7.500-9 12.500z"/>',
    'user':
        '<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 4-6 8-6s8 2 8 6"/>',
    'users': '<circle cx="9" cy="8" r="4"/><path d="M2 21c0-4 3-6 7-6s7 2 7 6M16 4a4 4 0 010 8M18 15c3 1 4 3 4 6"/>',
    'community': '<path d="M16 21v-2a4 4 0 00-4-4H6a4 4 0 00-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M20 8v6M23 11h-6"/>',
  };

  @override
  Widget build(BuildContext context) {
    return SvgPicture.string(
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="#000000" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${_paths[name]}</svg>',
      width: size,
      height: size,
      colorFilter: ColorFilter.mode(
        color ?? Theme.of(context).colorScheme.onSurface,
        BlendMode.srcIn,
      ),
    );
  }
}

class _Brand extends StatelessWidget {
  const _Brand();

  @override
  Widget build(BuildContext context) {
    return Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        SvgPicture.asset('assets/chatledger_mark.svg', width: 36, height: 36),
        const SizedBox(width: 10),
        RichText(
          text: TextSpan(
            style: Theme.of(context).textTheme.titleMedium
                ?.copyWith(fontWeight: FontWeight.w800, letterSpacing: -0.5),
            children: [
              const TextSpan(text: 'Chat'),
              TextSpan(
                text: 'Ledger',
                style: TextStyle(color: Theme.of(context).colorScheme.primary),
              ),
            ],
          ),
        ),
      ],
    );
  }
}
