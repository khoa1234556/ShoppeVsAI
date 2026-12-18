CREATE TABLE `chat_threads` (
  `id` VARCHAR(30) NOT NULL,
  `buyerId` VARCHAR(30) NOT NULL,
  `shopId` VARCHAR(30) NOT NULL,
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updatedAt` DATETIME(3) NOT NULL,
  UNIQUE INDEX `chat_threads_buyerId_shopId_key`(`buyerId`, `shopId`),
  INDEX `chat_threads_shopId_updatedAt_idx`(`shopId`, `updatedAt`),
  INDEX `chat_threads_buyerId_updatedAt_idx`(`buyerId`, `updatedAt`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `chat_messages` (
  `id` VARCHAR(30) NOT NULL,
  `threadId` VARCHAR(30) NOT NULL,
  `senderId` VARCHAR(30) NULL,
  `senderRole` ENUM('BUYER', 'SHOP', 'BOT') NOT NULL,
  `body` VARCHAR(2000) NOT NULL,
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  INDEX `chat_messages_threadId_createdAt_idx`(`threadId`, `createdAt`),
  INDEX `chat_messages_senderId_createdAt_idx`(`senderId`, `createdAt`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

ALTER TABLE `chat_threads`
  ADD CONSTRAINT `chat_threads_buyerId_fkey` FOREIGN KEY (`buyerId`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT `chat_threads_shopId_fkey` FOREIGN KEY (`shopId`) REFERENCES `shops`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE `chat_messages`
  ADD CONSTRAINT `chat_messages_threadId_fkey` FOREIGN KEY (`threadId`) REFERENCES `chat_threads`(`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT `chat_messages_senderId_fkey` FOREIGN KEY (`senderId`) REFERENCES `users`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
