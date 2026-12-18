ALTER TABLE `users`
  ADD COLUMN `isPlatformAdmin` BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE `shops`
  ADD COLUMN `commissionRateBps` INTEGER NOT NULL DEFAULT 1000;

ALTER TABLE `orders`
  ADD COLUMN `discountVnd` INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN `voucherCode` VARCHAR(80) NULL;

ALTER TABLE `shop_orders`
  ADD COLUMN `platformFeeVnd` INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN `shopVoucherDiscountVnd` INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN `affiliateCommissionVnd` INTEGER NOT NULL DEFAULT 0;

ALTER TABLE `order_items`
  ADD COLUMN `affiliateLinkId` VARCHAR(30) NULL;

CREATE TABLE `vouchers` (
  `id` VARCHAR(30) NOT NULL,
  `code` VARCHAR(80) NOT NULL,
  `name` VARCHAR(120) NOT NULL,
  `fundingSource` ENUM('PLATFORM', 'SHOP') NOT NULL,
  `shopId` VARCHAR(30) NULL,
  `discountType` ENUM('PERCENTAGE', 'FIXED') NOT NULL,
  `discountValue` INTEGER NOT NULL,
  `maxDiscountVnd` INTEGER NULL,
  `minimumProductPriceVnd` INTEGER NOT NULL DEFAULT 0,
  `minimumSubtotalVnd` INTEGER NOT NULL DEFAULT 0,
  `maxUses` INTEGER NOT NULL,
  `maxUsesPerUser` INTEGER NOT NULL DEFAULT 1,
  `usedCount` INTEGER NOT NULL DEFAULT 0,
  `budgetVnd` INTEGER NOT NULL,
  `budgetUsedVnd` INTEGER NOT NULL DEFAULT 0,
  `startsAt` DATETIME(3) NOT NULL,
  `endsAt` DATETIME(3) NOT NULL,
  `isActive` BOOLEAN NOT NULL DEFAULT true,
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updatedAt` DATETIME(3) NOT NULL,
  UNIQUE INDEX `vouchers_code_key`(`code`),
  INDEX `vouchers_shopId_isActive_startsAt_endsAt_idx`(`shopId`, `isActive`, `startsAt`, `endsAt`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `voucher_packages` (
  `id` VARCHAR(30) NOT NULL,
  `name` VARCHAR(120) NOT NULL,
  `purchasePriceVnd` INTEGER NOT NULL,
  `discountBudgetVnd` INTEGER NOT NULL,
  `voucherUses` INTEGER NOT NULL,
  `isActive` BOOLEAN NOT NULL DEFAULT true,
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updatedAt` DATETIME(3) NOT NULL,
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `voucher_package_purchases` (
  `id` VARCHAR(30) NOT NULL,
  `packageId` VARCHAR(30) NOT NULL,
  `shopId` VARCHAR(30) NOT NULL,
  `idempotencyKey` VARCHAR(128) NOT NULL,
  `status` ENUM('PENDING', 'PAID', 'CANCELLED') NOT NULL DEFAULT 'PENDING',
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `confirmedAt` DATETIME(3) NULL,
  UNIQUE INDEX `voucher_package_purchases_shopId_idempotencyKey_key`(`shopId`, `idempotencyKey`),
  INDEX `voucher_package_purchases_shopId_status_createdAt_idx`(`shopId`, `status`, `createdAt`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `voucher_wallets` (
  `id` VARCHAR(30) NOT NULL,
  `shopId` VARCHAR(30) NOT NULL,
  `remainingUses` INTEGER NOT NULL DEFAULT 0,
  `remainingBudgetVnd` INTEGER NOT NULL DEFAULT 0,
  `updatedAt` DATETIME(3) NOT NULL,
  UNIQUE INDEX `voucher_wallets_shopId_key`(`shopId`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `voucher_redemptions` (
  `id` VARCHAR(30) NOT NULL,
  `voucherId` VARCHAR(30) NOT NULL,
  `orderId` VARCHAR(30) NOT NULL,
  `userId` VARCHAR(30) NOT NULL,
  `discountVnd` INTEGER NOT NULL,
  `platformFundedVnd` INTEGER NOT NULL DEFAULT 0,
  `shopFundedVnd` INTEGER NOT NULL DEFAULT 0,
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  UNIQUE INDEX `voucher_redemptions_orderId_key`(`orderId`),
  INDEX `voucher_redemptions_voucherId_userId_createdAt_idx`(`voucherId`, `userId`, `createdAt`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `voucher_allocations` (
  `id` VARCHAR(30) NOT NULL,
  `redemptionId` VARCHAR(30) NOT NULL,
  `shopOrderId` VARCHAR(30) NOT NULL,
  `discountVnd` INTEGER NOT NULL,
  `platformFundedVnd` INTEGER NOT NULL DEFAULT 0,
  `shopFundedVnd` INTEGER NOT NULL DEFAULT 0,
  UNIQUE INDEX `voucher_allocations_redemptionId_shopOrderId_key`(`redemptionId`, `shopOrderId`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `affiliate_profiles` (
  `id` VARCHAR(30) NOT NULL,
  `userId` VARCHAR(30) NOT NULL,
  `status` ENUM('PENDING', 'APPROVED', 'REJECTED') NOT NULL DEFAULT 'PENDING',
  `commissionBps` INTEGER NOT NULL DEFAULT 500,
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updatedAt` DATETIME(3) NOT NULL,
  UNIQUE INDEX `affiliate_profiles_userId_key`(`userId`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `affiliate_links` (
  `id` VARCHAR(30) NOT NULL,
  `trackingCode` VARCHAR(32) NOT NULL,
  `affiliateUserId` VARCHAR(30) NOT NULL,
  `productId` VARCHAR(30) NOT NULL,
  `clickCount` INTEGER NOT NULL DEFAULT 0,
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  UNIQUE INDEX `affiliate_links_trackingCode_key`(`trackingCode`),
  INDEX `affiliate_links_affiliateUserId_createdAt_idx`(`affiliateUserId`, `createdAt`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `affiliate_commissions` (
  `id` VARCHAR(30) NOT NULL,
  `affiliateUserId` VARCHAR(30) NOT NULL,
  `linkId` VARCHAR(30) NOT NULL,
  `orderItemId` VARCHAR(30) NOT NULL,
  `amountVnd` INTEGER NOT NULL,
  `status` ENUM('PENDING', 'AVAILABLE', 'PAID', 'REVERSED') NOT NULL DEFAULT 'PENDING',
  `availableAt` DATETIME(3) NOT NULL,
  `paidAt` DATETIME(3) NULL,
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  UNIQUE INDEX `affiliate_commissions_orderItemId_key`(`orderItemId`),
  INDEX `affiliate_commissions_affiliateUserId_status_availableAt_idx`(`affiliateUserId`, `status`, `availableAt`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `ledger_entries` (
  `id` VARCHAR(30) NOT NULL,
  `sourceKey` VARCHAR(191) NOT NULL,
  `orderId` VARCHAR(30) NULL,
  `shopOrderId` VARCHAR(30) NULL,
  `partyType` ENUM('PLATFORM', 'SHOP', 'AFFILIATE', 'CARRIER') NOT NULL,
  `partyId` VARCHAR(30) NULL,
  `entryType` VARCHAR(60) NOT NULL,
  `amountVnd` INTEGER NOT NULL,
  `status` ENUM('POSTED', 'REVERSED') NOT NULL DEFAULT 'POSTED',
  `description` VARCHAR(300) NOT NULL,
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  UNIQUE INDEX `ledger_entries_sourceKey_key`(`sourceKey`),
  INDEX `ledger_entries_partyType_partyId_createdAt_idx`(`partyType`, `partyId`, `createdAt`),
  INDEX `ledger_entries_orderId_createdAt_idx`(`orderId`, `createdAt`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

ALTER TABLE `vouchers`
  ADD CONSTRAINT `vouchers_shopId_fkey` FOREIGN KEY (`shopId`) REFERENCES `shops`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE `voucher_package_purchases`
  ADD CONSTRAINT `voucher_package_purchases_packageId_fkey` FOREIGN KEY (`packageId`) REFERENCES `voucher_packages`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT `voucher_package_purchases_shopId_fkey` FOREIGN KEY (`shopId`) REFERENCES `shops`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `voucher_wallets`
  ADD CONSTRAINT `voucher_wallets_shopId_fkey` FOREIGN KEY (`shopId`) REFERENCES `shops`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE `voucher_redemptions`
  ADD CONSTRAINT `voucher_redemptions_voucherId_fkey` FOREIGN KEY (`voucherId`) REFERENCES `vouchers`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT `voucher_redemptions_orderId_fkey` FOREIGN KEY (`orderId`) REFERENCES `orders`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE `voucher_allocations`
  ADD CONSTRAINT `voucher_allocations_redemptionId_fkey` FOREIGN KEY (`redemptionId`) REFERENCES `voucher_redemptions`(`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT `voucher_allocations_shopOrderId_fkey` FOREIGN KEY (`shopOrderId`) REFERENCES `shop_orders`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE `affiliate_profiles`
  ADD CONSTRAINT `affiliate_profiles_userId_fkey` FOREIGN KEY (`userId`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE `affiliate_links`
  ADD CONSTRAINT `affiliate_links_affiliateUserId_fkey` FOREIGN KEY (`affiliateUserId`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT `affiliate_links_productId_fkey` FOREIGN KEY (`productId`) REFERENCES `products`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE `affiliate_commissions`
  ADD CONSTRAINT `affiliate_commissions_affiliateUserId_fkey` FOREIGN KEY (`affiliateUserId`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT `affiliate_commissions_linkId_fkey` FOREIGN KEY (`linkId`) REFERENCES `affiliate_links`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT `affiliate_commissions_orderItemId_fkey` FOREIGN KEY (`orderItemId`) REFERENCES `order_items`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `order_items`
  ADD CONSTRAINT `order_items_affiliateLinkId_fkey` FOREIGN KEY (`affiliateLinkId`) REFERENCES `affiliate_links`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE `ledger_entries`
  ADD CONSTRAINT `ledger_entries_orderId_fkey` FOREIGN KEY (`orderId`) REFERENCES `orders`(`id`) ON DELETE SET NULL ON UPDATE CASCADE,
  ADD CONSTRAINT `ledger_entries_shopOrderId_fkey` FOREIGN KEY (`shopOrderId`) REFERENCES `shop_orders`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
