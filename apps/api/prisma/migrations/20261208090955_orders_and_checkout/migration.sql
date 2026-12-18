-- CreateTable
CREATE TABLE `orders` (
    `id` VARCHAR(30) NOT NULL,
    `userId` VARCHAR(30) NOT NULL,
    `idempotencyKey` VARCHAR(128) NOT NULL,
    `status` ENUM('PLACED', 'CANCELLED') NOT NULL DEFAULT 'PLACED',
    `paymentMethod` ENUM('COD') NOT NULL DEFAULT 'COD',
    `paymentStatus` ENUM('COD_PENDING', 'COD_COLLECTED', 'SETTLED') NOT NULL DEFAULT 'COD_PENDING',
    `recipientName` VARCHAR(120) NOT NULL,
    `recipientPhone` VARCHAR(20) NOT NULL,
    `addressLine` VARCHAR(300) NOT NULL,
    `province` VARCHAR(120) NOT NULL,
    `subtotalVnd` INTEGER NOT NULL,
    `shippingFeeVnd` INTEGER NOT NULL,
    `totalVnd` INTEGER NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `orders_userId_createdAt_idx`(`userId`, `createdAt`),
    UNIQUE INDEX `orders_userId_idempotencyKey_key`(`userId`, `idempotencyKey`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `shop_orders` (
    `id` VARCHAR(30) NOT NULL,
    `orderId` VARCHAR(30) NOT NULL,
    `shopId` VARCHAR(30) NOT NULL,
    `status` ENUM('PLACED', 'CONFIRMED', 'CANCELLED') NOT NULL DEFAULT 'PLACED',
    `subtotalVnd` INTEGER NOT NULL,
    `shippingFeeVnd` INTEGER NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `shop_orders_shopId_status_createdAt_idx`(`shopId`, `status`, `createdAt`),
    INDEX `shop_orders_orderId_idx`(`orderId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `order_items` (
    `id` VARCHAR(30) NOT NULL,
    `shopOrderId` VARCHAR(30) NOT NULL,
    `productId` VARCHAR(30) NOT NULL,
    `variantId` VARCHAR(30) NOT NULL,
    `productName` VARCHAR(191) NOT NULL,
    `variantName` VARCHAR(120) NOT NULL,
    `sku` VARCHAR(80) NOT NULL,
    `unitPriceVnd` INTEGER NOT NULL,
    `quantity` INTEGER NOT NULL,
    `lineTotalVnd` INTEGER NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `order_items_productId_idx`(`productId`),
    INDEX `order_items_variantId_idx`(`variantId`),
    INDEX `order_items_shopOrderId_idx`(`shopOrderId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `orders` ADD CONSTRAINT `orders_userId_fkey` FOREIGN KEY (`userId`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `shop_orders` ADD CONSTRAINT `shop_orders_orderId_fkey` FOREIGN KEY (`orderId`) REFERENCES `orders`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `shop_orders` ADD CONSTRAINT `shop_orders_shopId_fkey` FOREIGN KEY (`shopId`) REFERENCES `shops`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `order_items` ADD CONSTRAINT `order_items_shopOrderId_fkey` FOREIGN KEY (`shopOrderId`) REFERENCES `shop_orders`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `order_items` ADD CONSTRAINT `order_items_productId_fkey` FOREIGN KEY (`productId`) REFERENCES `products`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `order_items` ADD CONSTRAINT `order_items_variantId_fkey` FOREIGN KEY (`variantId`) REFERENCES `product_variants`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
