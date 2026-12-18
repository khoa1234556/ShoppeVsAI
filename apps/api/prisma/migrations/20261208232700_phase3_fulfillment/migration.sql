ALTER TABLE `shop_orders`
  MODIFY `status` ENUM('PLACED', 'CONFIRMED', 'PACKED', 'SHIPPED', 'DELIVERED', 'CANCELLED') NOT NULL DEFAULT 'PLACED';

CREATE TABLE `shipments` (
  `id` VARCHAR(30) NOT NULL,
  `shopOrderId` VARCHAR(30) NOT NULL,
  `carrier` VARCHAR(100) NOT NULL,
  `trackingNumber` VARCHAR(120) NOT NULL,
  `status` ENUM('IN_TRANSIT', 'DELIVERED') NOT NULL DEFAULT 'IN_TRANSIT',
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updatedAt` DATETIME(3) NOT NULL,
  UNIQUE INDEX `shipments_shopOrderId_key`(`shopOrderId`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `shop_return_requests` (
  `id` VARCHAR(30) NOT NULL,
  `shopOrderId` VARCHAR(30) NOT NULL,
  `reason` VARCHAR(1000) NOT NULL,
  `status` ENUM('REQUESTED', 'APPROVED', 'REJECTED', 'COMPLETED') NOT NULL DEFAULT 'REQUESTED',
  `resolutionNote` VARCHAR(500) NULL,
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updatedAt` DATETIME(3) NOT NULL,
  UNIQUE INDEX `shop_return_requests_shopOrderId_key`(`shopOrderId`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

ALTER TABLE `shipments`
  ADD CONSTRAINT `shipments_shopOrderId_fkey` FOREIGN KEY (`shopOrderId`) REFERENCES `shop_orders`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE `shop_return_requests`
  ADD CONSTRAINT `shop_return_requests_shopOrderId_fkey` FOREIGN KEY (`shopOrderId`) REFERENCES `shop_orders`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
