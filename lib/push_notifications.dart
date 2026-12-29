import 'dart:async';

import 'package:firebase_messaging/firebase_messaging.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter_local_notifications/flutter_local_notifications.dart';

import 'chatledger_repository.dart';

class PushNotificationService {
  PushNotificationService._();

  static final PushNotificationService instance = PushNotificationService._();
  final ValueNotifier<int> messageOpenCount = ValueNotifier(0);
  final FirebaseMessaging _messaging = FirebaseMessaging.instance;
  final FlutterLocalNotificationsPlugin _localNotifications =
      FlutterLocalNotificationsPlugin();
  StreamSubscription<String>? _tokenRefreshSubscription;
  bool _initialized = false;

  Future<void> initialize({
    required String uid,
    required ChatLedgerRepository repository,
  }) async {
    if (kIsWeb || defaultTargetPlatform != TargetPlatform.android) return;
    if (!_initialized) {
      await _localNotifications.initialize(
        settings: const InitializationSettings(
          android: AndroidInitializationSettings('@mipmap/ic_launcher'),
        ),
        onDidReceiveNotificationResponse: (_) => messageOpenCount.value++,
      );
      await _localNotifications
          .resolvePlatformSpecificImplementation<
            AndroidFlutterLocalNotificationsPlugin
          >()
          ?.createNotificationChannel(
            const AndroidNotificationChannel(
              'chat_messages',
              'Messages',
              description: 'New ChatLedger messages',
              importance: Importance.high,
            ),
          );
      FirebaseMessaging.onMessage.listen(_showForegroundMessage);
      FirebaseMessaging.onMessageOpenedApp.listen((_) {
        messageOpenCount.value++;
      });
      final initialMessage = await _messaging.getInitialMessage();
      if (initialMessage != null) messageOpenCount.value++;
      _initialized = true;
    }
    final notificationSettings = await _messaging.getNotificationSettings();
    final authorized =
        notificationSettings.authorizationStatus ==
            AuthorizationStatus.authorized ||
        notificationSettings.authorizationStatus ==
            AuthorizationStatus.provisional;
    if (authorized) {
      // FCM Admin sends to registration tokens; FIDs are not interchangeable here.
      // ignore: deprecated_member_use
      final token = await _messaging.getToken();
      if (token != null &&
          token.isNotEmpty &&
          await repository.hasPushToken(uid: uid, token: token)) {
        await repository.savePushToken(
          uid: uid,
          token: token,
          platform: 'android',
        );
        await _watchTokenRefresh(uid, repository);
      }
    }
  }

  Future<void> enable({
    required String uid,
    required ChatLedgerRepository repository,
  }) async {
    if (kIsWeb || defaultTargetPlatform != TargetPlatform.android) {
      throw UnsupportedError('Push notifications are configured for Android.');
    }
    await initialize(uid: uid, repository: repository);
    final permission = await _messaging.requestPermission(
      alert: true,
      badge: true,
      sound: true,
    );
    if (permission.authorizationStatus != AuthorizationStatus.authorized &&
        permission.authorizationStatus != AuthorizationStatus.provisional) {
      throw StateError('Notification permission was not granted.');
    }
    // ignore: deprecated_member_use
    final token = await _messaging.getToken();
    if (token == null || token.isEmpty) {
      throw StateError('Firebase did not return an Android push token.');
    }
    await repository.savePushToken(uid: uid, token: token, platform: 'android');
    await _watchTokenRefresh(uid, repository);
  }

  Future<void> _watchTokenRefresh(
    String uid,
    ChatLedgerRepository repository,
  ) async {
    await _tokenRefreshSubscription?.cancel();
    // ignore: deprecated_member_use
    _tokenRefreshSubscription = _messaging.onTokenRefresh.listen(
      (refreshedToken) {
        unawaited(
          repository
              .savePushToken(
                uid: uid,
                token: refreshedToken,
                platform: 'android',
              )
              .catchError((Object error) {
                debugPrint('Could not update the Android push token: $error');
              }),
        );
      },
      onError: (Object error) {
        debugPrint('Android push-token refresh failed: $error');
      },
    );
  }

  Future<void> disable({
    required String uid,
    required ChatLedgerRepository repository,
  }) async {
    if (kIsWeb || defaultTargetPlatform != TargetPlatform.android) {
      throw UnsupportedError('Push notifications are configured for Android.');
    }
    // ignore: deprecated_member_use
    final token = await _messaging.getToken();
    if (token != null && token.isNotEmpty) {
      await repository.removePushToken(uid: uid, token: token);
      // ignore: deprecated_member_use
      await _messaging.deleteToken();
    }
    await _tokenRefreshSubscription?.cancel();
    _tokenRefreshSubscription = null;
  }

  Future<void> _showForegroundMessage(RemoteMessage message) async {
    final notification = message.notification;
    if (notification == null) return;
    try {
      await _localNotifications.show(
        id: DateTime.now().millisecondsSinceEpoch.remainder(2147483647),
        title: notification.title ?? 'ChatLedger',
        body: notification.body ?? 'You have a new message.',
        notificationDetails: const NotificationDetails(
          android: AndroidNotificationDetails(
            'chat_messages',
            'Messages',
            channelDescription: 'New ChatLedger messages',
            importance: Importance.high,
            priority: Priority.high,
          ),
        ),
        payload: message.data['conversationId']?.toString(),
      );
    } catch (error) {
      debugPrint('Could not show a foreground message notification: $error');
    }
  }
}
