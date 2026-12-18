ALTER TABLE `shipments`
  ADD COLUMN `courierUserId` VARCHAR(30) NULL,
  ADD INDEX `shipments_courierUserId_status_idx`(`courierUserId`, `status`),
  ADD CONSTRAINT `shipments_courierUserId_fkey` FOREIGN KEY (`courierUserId`) REFERENCES `users`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
