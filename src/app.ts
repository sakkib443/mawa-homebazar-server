import cors from 'cors';
import express, { Application, Request, Response } from 'express';
import cookieParser from 'cookie-parser';

import globalErrorHandler from './app/middlewares/globalErrorHandler';
import notFoundHandler from './app/middlewares/notFoundHandler';
import config from './app/config';
import { imageResizer } from './app/middlewares/imageResizer';
import { UPLOAD_DIR } from './app/utils/cloudinary';

// ── Route Imports ────────────────────────────────────────────────
import { AuthRoutes } from './app/modules/auth/auth.routes';
import { UserRoutes } from './app/modules/user/user.routes';
import { CategoryRoutes } from './app/modules/category/category.routes';
import { ProductRoutes } from './app/modules/product/product.routes';
import { OrderRoutes } from './app/modules/order/order.routes';
import { ReviewRoutes } from './app/modules/review/review.routes';
import { CouponRoutes } from './app/modules/coupon/coupon.routes';
import { PaymentRoutes } from './app/modules/payment/payment.routes';
import { FinanceRoutes } from './app/modules/finance/finance.routes';
import { ShippingRoutes } from './app/modules/shipping/shipping.routes';
import { AnalyticsRoutes } from './app/modules/analytics/analytics.routes';
import { InquiryRoutes } from './app/modules/inquiry/inquiry.routes';
import { OrderRequestRoutes } from './app/modules/orderRequest/orderRequest.routes';
import { UploadRoutes } from './app/modules/upload/upload.routes';
import { SiteContentRoutes } from './app/modules/siteContent/siteContent.routes';
import { OfferRoutes } from './app/modules/offer/offer.routes';
import { RoleRoutes } from './app/modules/role/role.routes';
import { InvoiceRoutes } from './app/modules/invoice/invoice.routes';
import { ReturnRoutes } from './app/modules/return/return.routes';
import { NotificationRoutes } from './app/modules/notification/notification.routes';
import { ActivityLogRoutes } from './app/modules/activityLog/activityLog.routes';
import { NewsletterRoutes } from './app/modules/newsletter/newsletter.routes';
import { CourierRoutes } from './app/modules/courier/courier.routes';
import { ImageSearchRoutes } from './app/modules/imageSearch/imageSearch.routes';
import { GeoRoutes } from './app/modules/geo/geo.routes';
import { DealerRoutes } from './app/modules/dealer/dealer.routes';
import { CompanyRoutes } from './app/modules/company/company.routes';
import { RetailerRoutes } from './app/modules/retailer/retailer.routes';
import { ChatRoutes } from './app/modules/chat/chat.routes';
import { WalletRoutes } from './app/modules/wallet/wallet.routes';
import { CompanyServiceRoutes } from './app/modules/companyService/companyService.routes';

const app: Application = express();

// ── Body Parsers ─────────────────────────────────────────────────
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));
app.use(cookieParser());

// ── CORS ─────────────────────────────────────────────────────────
const allowedOrigins = [
    config.frontend_url,
    'http://localhost:3000',
    'http://localhost:3001',
].filter(Boolean);

app.use(cors({
    origin: function (origin, callback) {
        if (!origin) return callback(null, true);
        if (allowedOrigins.indexOf(origin) !== -1 || config.env !== 'production') {
            callback(null, true);
        } else {
            callback(null, true); // Allow all for now
        }
    },
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
    // Let browsers remember the preflight answer instead of sending an extra
    // OPTIONS round trip before every signed-in request.
    maxAge: 86400,
}));

// ── Static: locally-stored image uploads ─────────────────────────
// Serves files written by disk storage (when Cloudinary isn't configured).
// e.g. GET /uploads/product_123.jpg
// ?w=<px> returns a small WebP copy instead of the multi-MB original.
// File names are unique per upload, so browsers may keep them for a long time.
app.use('/uploads', imageResizer, express.static(UPLOAD_DIR, { maxAge: '30d' }));

// ── Health Check ─────────────────────────────────────────────────
app.get('/', (req: Request, res: Response) => {
    res.status(200).json({
        success: true,
        message: '🛒 Mawa Homebazar BD API Server is running!',
        version: '1.0.0',
        environment: config.env,
        timestamp: new Date().toISOString(),
    });
});

app.get('/api/health', (req: Request, res: Response) => {
    res.status(200).json({ success: true, message: 'API is healthy', uptime: process.uptime() });
});

// ── API Routes ───────────────────────────────────────────────────
app.use('/api/auth', AuthRoutes);
app.use('/api/users', UserRoutes);
app.use('/api/categories', CategoryRoutes);
app.use('/api/products', ProductRoutes);
app.use('/api/orders', OrderRoutes);
app.use('/api/reviews', ReviewRoutes);
app.use('/api/coupons', CouponRoutes);
app.use('/api/payments', PaymentRoutes);
app.use('/api/finance', FinanceRoutes);
app.use('/api/shipping', ShippingRoutes);
app.use('/api/analytics', AnalyticsRoutes);
app.use('/api/inquiries', InquiryRoutes);
app.use('/api/order-requests', OrderRequestRoutes);
app.use('/api/upload', UploadRoutes);
app.use('/api/site-content', SiteContentRoutes);
app.use('/api/offers', OfferRoutes);
app.use('/api/roles', RoleRoutes);
app.use('/api/invoices', InvoiceRoutes);
app.use('/api/returns', ReturnRoutes);
app.use('/api/notifications', NotificationRoutes);
app.use('/api/activity-logs', ActivityLogRoutes);
app.use('/api/newsletter', NewsletterRoutes);
app.use('/api/courier', CourierRoutes);
app.use('/api/image-search', ImageSearchRoutes);
app.use('/api/geo', GeoRoutes);
app.use('/api/dealers', DealerRoutes);
app.use('/api/companies', CompanyRoutes);
app.use('/api/retailers', RetailerRoutes);
app.use('/api/chat', ChatRoutes);
app.use('/api/wallet', WalletRoutes);
app.use('/api/company-services', CompanyServiceRoutes);

// ── Error Handlers ────────────────────────────────────────────────
app.use(notFoundHandler);
app.use(globalErrorHandler);

export default app;
