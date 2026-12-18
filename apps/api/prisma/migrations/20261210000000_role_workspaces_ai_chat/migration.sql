ALTER TABLE `users`
  ADD COLUMN `avatarUrl` VARCHAR(500) NULL,
  ADD COLUMN `isCourier` BOOLEAN NOT NULL DEFAULT false;

CREATE TABLE `ai_conversations` (
  `id` VARCHAR(30) NOT NULL,
  `userId` VARCHAR(30) NOT NULL,
  `title` VARCHAR(120) NOT NULL DEFAULT 'Cuộc trò chuyện mới',
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updatedAt` DATETIME(3) NOT NULL,
  PRIMARY KEY (`id`),
  INDEX `ai_conversations_userId_updatedAt_idx` (`userId`, `updatedAt`),
  CONSTRAINT `ai_conversations_userId_fkey`
    FOREIGN KEY (`userId`) REFERENCES `users` (`id`) ON DELETE CASCADE ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `ai_messages` (
  `id` VARCHAR(30) NOT NULL,
  `conversationId` VARCHAR(30) NOT NULL,
  `role` ENUM('USER', 'ASSISTANT') NOT NULL,
  `body` VARCHAR(2000) NOT NULL,
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  INDEX `ai_messages_conversationId_createdAt_idx` (`conversationId`, `createdAt`),
  CONSTRAINT `ai_messages_conversationId_fkey`
    FOREIGN KEY (`conversationId`) REFERENCES `ai_conversations` (`id`) ON DELETE CASCADE ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
