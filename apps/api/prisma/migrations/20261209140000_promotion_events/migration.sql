CREATE TABLE `promotion_events` (
  `id` VARCHAR(30) NOT NULL,
  `name` VARCHAR(160) NOT NULL,
  `description` TEXT NULL,
  `startsAt` DATETIME(3) NOT NULL,
  `endsAt` DATETIME(3) NOT NULL,
  `isActive` BOOLEAN NOT NULL DEFAULT true,
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updatedAt` DATETIME(3) NOT NULL,
  INDEX `promotion_events_isActive_startsAt_endsAt_idx`(`isActive`, `startsAt`, `endsAt`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `promotion_event_shops` (
  `eventId` VARCHAR(30) NOT NULL,
  `shopId` VARCHAR(30) NOT NULL,
  INDEX `promotion_event_shops_shopId_idx`(`shopId`),
  PRIMARY KEY (`eventId`, `shopId`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `promotion_event_products` (
  `eventId` VARCHAR(30) NOT NULL,
  `productId` VARCHAR(30) NOT NULL,
  INDEX `promotion_event_products_productId_idx`(`productId`),
  PRIMARY KEY (`eventId`, `productId`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `promotion_event_vouchers` (
  `eventId` VARCHAR(30) NOT NULL,
  `voucherId` VARCHAR(30) NOT NULL,
  INDEX `promotion_event_vouchers_voucherId_idx`(`voucherId`),
  PRIMARY KEY (`eventId`, `voucherId`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

ALTER TABLE `promotion_event_shops`
  ADD CONSTRAINT `promotion_event_shops_eventId_fkey` FOREIGN KEY (`eventId`) REFERENCES `promotion_events`(`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT `promotion_event_shops_shopId_fkey` FOREIGN KEY (`shopId`) REFERENCES `shops`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE `promotion_event_products`
  ADD CONSTRAINT `promotion_event_products_eventId_fkey` FOREIGN KEY (`eventId`) REFERENCES `promotion_events`(`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT `promotion_event_products_productId_fkey` FOREIGN KEY (`productId`) REFERENCES `products`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE `promotion_event_vouchers`
  ADD CONSTRAINT `promotion_event_vouchers_eventId_fkey` FOREIGN KEY (`eventId`) REFERENCES `promotion_events`(`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT `promotion_event_vouchers_voucherId_fkey` FOREIGN KEY (`voucherId`) REFERENCES `vouchers`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
