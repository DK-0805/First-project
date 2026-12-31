const { initializeApp } = require("firebase-admin/app");
const { getFirestore } = require("firebase-admin/firestore");
const { getMessaging } = require("firebase-admin/messaging");
const { onDocumentCreated } = require("firebase-functions/v2/firestore");
const logger = require("firebase-functions/logger");

initializeApp();

const firestore = getFirestore();
const messaging = getMessaging();

async function sendPushToUser(uid, { title, body, data }) {
  const tokenSnapshot = await firestore
    .collection("users")
    .doc(uid)
    .collection("pushTokens")
    .get();
  const tokenDocuments = tokenSnapshot.docs.filter(
    (doc) => typeof doc.data().token === "string" && doc.data().token.length > 0
  );
  if (tokenDocuments.length === 0) return;

  const results = await messaging.sendEach(
    tokenDocuments.map((doc) => ({
      token: doc.data().token,
      notification: { title, body },
      data,
      android: {
        priority: "high",
        notification: { channelId: "chat_messages" }
      }
    }))
  );
  const staleTokenCodes = new Set([
    "messaging/invalid-registration-token",
    "messaging/registration-token-not-registered"
  ]);
  const deletions = [];
  results.responses.forEach((result, index) => {
    if (result.success) return;
    const code = result.error?.code || "unknown";
    if (staleTokenCodes.has(code)) {
      deletions.push(tokenDocuments[index].ref.delete());
    } else {
      logger.error("Could not send ChatLedger push notification", {
        recipientUid: uid,
        platform: tokenDocuments[index].data().platform || "unknown",
        code
      });
    }
  });
  await Promise.all(deletions);
}

async function notifyPostRecipients(post, { postId, communityId }) {
  const authorUid = typeof post.authorUid === "string" ? post.authorUid : "";
  if (!authorUid) return;

  let recipients;
  if (communityId) {
    const community = await firestore.collection("communities").doc(communityId).get();
    const members = community.data()?.members;
    recipients = Array.isArray(members)
      ? members.filter((uid) => typeof uid === "string" && uid.length > 0 && uid !== authorUid)
      : [];
  } else {
    const author = await firestore.collection("users").doc(authorUid).get();
    const followers = author.data()?.followers;
    recipients = Array.isArray(followers)
      ? followers.filter((uid) => typeof uid === "string" && uid.length > 0 && uid !== authorUid)
      : [];
  }

  const uniqueRecipients = [...new Set(recipients)];
  for (let offset = 0; offset < uniqueRecipients.length; offset += 25) {
    await Promise.all(uniqueRecipients.slice(offset, offset + 25).map((uid) =>
      firestore.collection("users").doc(uid).collection("notifications").add({
        actorUid: authorUid,
        actorName: post.authorName || "Member",
        actorPhoto: post.authorPhoto || "",
        type: "post",
        text: "shared a new thread",
        postId,
        createdAtMs: Date.now(),
        read: false
      })
    ));
  }
}

exports.notifyMessageRecipient = onDocumentCreated(
  "conversations/{conversationId}/messages/{messageId}",
  async (event) => {
    const message = event.data?.data();
    if (!message?.senderUid || typeof message.text !== "string") return;

    const conversationSnapshot = await firestore
      .collection("conversations")
      .doc(event.params.conversationId)
      .get();
    const participants = conversationSnapshot.data()?.participants;
    if (!Array.isArray(participants) || !participants.includes(message.senderUid)) {
      logger.warn("Skipping message push for an invalid conversation", {
        conversationId: event.params.conversationId
      });
      return;
    }

    const recipientUid = participants.find((uid) => uid !== message.senderUid);
    if (!recipientUid) return;

    const recipient = await firestore.collection("users").doc(recipientUid).get();
    if (recipient.data()?.notificationPreferences?.message === false) return;

    const title = message.senderName || "New message";
    const body = message.text.length > 160
      ? `${message.text.slice(0, 157)}...`
      : message.text;
    await sendPushToUser(recipientUid, {
      title,
      body,
      data: {
        type: "message",
        conversationId: event.params.conversationId
      }
    });
  }
);

exports.notifyActivityRecipient = onDocumentCreated(
  "users/{uid}/notifications/{notificationId}",
  async (event) => {
    const notification = event.data?.data();
    if (!notification) return;

    const recipient = await firestore.collection("users").doc(event.params.uid).get();
    const type = typeof notification.type === "string" ? notification.type : "";
    const preferenceKey = type === "unfollow" ? "follow" : type;
    if (recipient.data()?.notificationPreferences?.[preferenceKey] === false) return;

    const title = notification.actorName || "ChatLedger";
    const body = notification.text || "You have a new activity notification.";
    await sendPushToUser(event.params.uid, {
      title,
      body,
      data: {
        type: "activity",
        activityType: type,
        notificationId: event.params.notificationId
      }
    });
  }
);

exports.notifyPostFollowers = onDocumentCreated(
  "posts/{postId}",
  async (event) => {
    const post = event.data?.data();
    if (!post) return;
    await notifyPostRecipients(post, { postId: event.params.postId });
  }
);

exports.notifyCommunityPostMembers = onDocumentCreated(
  "communities/{communityId}/posts/{postId}",
  async (event) => {
    const post = event.data?.data();
    if (!post) return;
    await notifyPostRecipients(post, {
      postId: event.params.postId,
      communityId: event.params.communityId
    });
  }
);
