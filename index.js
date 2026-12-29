const { initializeApp } = require("firebase-admin/app");
const { getFirestore } = require("firebase-admin/firestore");
const { getMessaging } = require("firebase-admin/messaging");
const { onDocumentCreated } = require("firebase-functions/v2/firestore");
const logger = require("firebase-functions/logger");

initializeApp();

const firestore = getFirestore();
const messaging = getMessaging();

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

    const tokenSnapshot = await firestore
      .collection("users")
      .doc(recipientUid)
      .collection("pushTokens")
      .get();
    const tokenDocuments = tokenSnapshot.docs.filter(
      (doc) => typeof doc.data().token === "string" && doc.data().token.length > 0
    );
    if (tokenDocuments.length === 0) return;

    const title = message.senderName || "New message";
    const body = message.text.length > 160
      ? `${message.text.slice(0, 157)}...`
      : message.text;
    const results = await messaging.sendEach(
      tokenDocuments.map((doc) => ({
        token: doc.data().token,
        notification: { title, body },
        data: {
          type: "message",
          conversationId: event.params.conversationId
        },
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
        logger.error("Could not send ChatLedger message push", {
          recipientUid,
          platform: tokenDocuments[index].data().platform || "unknown",
          code
        });
      }
    });
    await Promise.all(deletions);
  }
);
