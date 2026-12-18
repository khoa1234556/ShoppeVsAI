ALTER TABLE `chat_threads`
  ADD COLUMN `contextProductId` VARCHAR(30) NULL,
  ADD COLUMN `contextSku` VARCHAR(80) NULL,
  ADD INDEX `chat_threads_contextProductId_idx`(`contextProductId`),
  ADD CONSTRAINT `chat_threads_contextProductId_fkey` FOREIGN KEY (`contextProductId`) REFERENCES `products`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
