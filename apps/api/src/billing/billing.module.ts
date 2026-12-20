import { Global, Module } from '@nestjs/common';
import { IdentityModule } from '../identity/identity.module';
import { OrgAccessService } from '../organizations/org-access.service';
import { AdminBillingController } from './admin-billing.controller';
import { BillingController } from './billing.controller';
import { BillingService } from './billing.service';
import { FxService } from './fx.service';
import { PromotionService } from './promotion.service';

/** Packages, payments, wallets and boosts. Global so publishing can check the payment gate. */
@Global()
@Module({
  imports: [IdentityModule],
  controllers: [BillingController, AdminBillingController],
  providers: [BillingService, PromotionService, FxService, OrgAccessService],
  exports: [BillingService, PromotionService, FxService],
})
export class BillingModule {}
