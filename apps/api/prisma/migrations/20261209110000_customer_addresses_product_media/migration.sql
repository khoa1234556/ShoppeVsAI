CREATE TABLE `customer_addresses` (
  `id` VARCHAR(30) NOT NULL,
  `userId` VARCHAR(30) NOT NULL,
  `label` VARCHAR(80) NOT NULL,
  `recipientName` VARCHAR(120) NOT NULL,
  `recipientPhone` VARCHAR(20) NOT NULL,
  `addressLine` VARCHAR(300) NOT NULL,
  `province` VARCHAR(120) NOT NULL,
  `isDefault` BOOLEAN NOT NULL DEFAULT false,
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updatedAt` DATETIME(3) NOT NULL,
  INDEX `customer_addresses_userId_isDefault_idx`(`userId`, `isDefault`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `product_media` (
  `id` VARCHAR(30) NOT NULL,
  `productId` VARCHAR(30) NOT NULL,
  `url` VARCHAR(500) NOT NULL,
  `type` ENUM('IMAGE', 'VIDEO') NOT NULL,
  `position` INTEGER NOT NULL DEFAULT 0,
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  INDEX `product_media_productId_position_idx`(`productId`, `position`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

ALTER TABLE `customer_addresses`
  ADD CONSTRAINT `customer_addresses_userId_fkey` FOREIGN KEY (`userId`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE `product_media`
  ADD CONSTRAINT `product_media_productId_fkey` FOREIGN KEY (`productId`) REFERENCES `products`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
