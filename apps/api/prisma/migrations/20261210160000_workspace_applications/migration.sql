ALTER TABLE `user_notifications`
  MODIFY `type` ENUM('ORDER_STATUS', 'APPLICATION_STATUS') NOT NULL;

CREATE TABLE `workspace_applications` (
  `id` VARCHAR(30) NOT NULL,
  `userId` VARCHAR(30) NOT NULL,
  `type` ENUM('SELLER', 'KOL') NOT NULL,
  `status` ENUM('DRAFT', 'PENDING', 'NEEDS_CHANGES', 'APPROVED', 'REJECTED', 'WITHDRAWN') NOT NULL DEFAULT 'PENDING',
  `activeKey` VARCHAR(60) NULL,
  `payload` JSON NOT NULL,
  `workspaceId` VARCHAR(30) NULL,
  `reviewNote` VARCHAR(1000) NULL,
  `reviewerId` VARCHAR(30) NULL,
  `submittedAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `reviewedAt` DATETIME(3) NULL,
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updatedAt` DATETIME(3) NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE INDEX `workspace_applications_activeKey_key` (`activeKey`),
  INDEX `workspace_applications_userId_type_status_idx` (`userId`, `type`, `status`),
  INDEX `workspace_applications_status_type_submittedAt_idx` (`status`, `type`, `submittedAt`),
  CONSTRAINT `workspace_applications_userId_fkey`
    FOREIGN KEY (`userId`) REFERENCES `users` (`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `workspace_applications_reviewerId_fkey`
    FOREIGN KEY (`reviewerId`) REFERENCES `users` (`id`) ON DELETE SET NULL ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
