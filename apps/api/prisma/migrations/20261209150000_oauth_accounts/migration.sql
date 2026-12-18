ALTER TABLE `users`
  MODIFY `passwordHash` VARCHAR(191) NULL;

CREATE TABLE `oauth_accounts` (
  `id` VARCHAR(30) NOT NULL,
  `provider` ENUM('GOOGLE', 'FACEBOOK') NOT NULL,
  `providerUserId` VARCHAR(191) NOT NULL,
  `email` VARCHAR(191) NOT NULL,
  `userId` VARCHAR(30) NOT NULL,
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updatedAt` DATETIME(3) NOT NULL,
  UNIQUE INDEX `oauth_accounts_provider_providerUserId_key`(`provider`, `providerUserId`),
  INDEX `oauth_accounts_userId_idx`(`userId`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

ALTER TABLE `oauth_accounts`
  ADD CONSTRAINT `oauth_accounts_userId_fkey` FOREIGN KEY (`userId`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
