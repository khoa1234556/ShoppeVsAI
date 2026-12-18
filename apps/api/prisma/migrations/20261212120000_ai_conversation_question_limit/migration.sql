ALTER TABLE `ai_conversations`
  ADD COLUMN `questionCount` INTEGER NOT NULL DEFAULT 0;

UPDATE `ai_conversations` AS conversation
SET `questionCount` = (
  SELECT COUNT(*)
  FROM `ai_messages` AS message
  WHERE message.`conversationId` = conversation.`id`
    AND message.`role` = 'USER'
);
