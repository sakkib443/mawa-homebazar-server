import { Types } from 'mongoose';
import { Order } from './order.model';
import { Dealer } from '../dealer/dealer.model';
import { Company } from '../company/company.model';
import { Product } from '../product/product.model';
import AppError from '../../utils/AppError';
import { emitFinanceUpdate } from '../../utils/socket';

/**
 * Edit / delete orders from the admin, dealer and company dashboards.
 *
 * One rule for all three: the caller may only touch orders inside their own
 * scope, resolved from THEIR profile — never from an id in the request.
 *   admin   → every order
 *   dealer  → orders delivering into their area (same scope as their list)
 *   company → orders for their own products
 */

type Caller = { userId: string; role: string };

/** Statuses where the goods are still in stock (not shipped out, not already restocked). */
const RESTOCK_STATUSES = ['pending', 'confirmed', 'processing'];
/** Partners may only delete orders that have not really started moving. */
const PARTNER_DELETABLE = ['pending', 'confirmed', 'cancelled'];
/** Partners cannot edit orders that are finished. */
const LOCKED_FOR_PARTNER = ['delivered', 'cancelled', 'returned', 'refunded'];

const ADDRESS_FIELDS = ['fullName', 'phone', 'email', 'address', 'area', 'city', 'postalCode'] as const;

const resolveScope = async (caller: Caller): Promise<{ filter: Record<string, any>; label: string }> => {
    if (caller.role === 'admin') return { filter: {}, label: 'Admin' };

    if (caller.role === 'dealer') {
        const dealer = await Dealer.findOne({ user: caller.userId });
        if (!dealer || dealer.status !== 'approved') throw new AppError(403, 'Your dealer account is not approved.');
        return { filter: { $or: [{ dealer: dealer._id }, { upazila: dealer.upazila }] }, label: 'Dealer' };
    }

    if (caller.role === 'company') {
        const company = await Company.findOne({ user: caller.userId });
        if (!company || company.status !== 'approved') throw new AppError(403, 'Your company account is not approved.');
        return {
            filter: { $or: [{ company: company._id }, { 'items.company': company._id }] },
            label: (company as any).name || 'Company',
        };
    }

    throw new AppError(403, 'You are not allowed to manage orders.');
};

const findScopedOrder = async (caller: Caller, id: string) => {
    if (!Types.ObjectId.isValid(id)) throw new AppError(400, 'Invalid order id.');
    const { filter, label } = await resolveScope(caller);
    const order = await Order.findOne({ _id: id, ...filter });
    if (!order) throw new AppError(404, 'Order not found.');
    return { order, label };
};

const clean = (v: unknown, max = 500): string => String(v ?? '').trim().slice(0, max);

const OrderManageService = {
    /**
     * Edit delivery details + notes. Admin may also adjust shipping cost and
     * discount; the total is then recomputed on the server.
     */
    async editOrder(caller: Caller, id: string, payload: Record<string, any>) {
        const { order, label } = await findScopedOrder(caller, id);
        const isAdmin = caller.role === 'admin';

        if (!isAdmin && LOCKED_FOR_PARTNER.includes(order.status)) {
            throw new AppError(400, `A ${order.status} order can no longer be edited.`);
        }

        const changes: string[] = [];
        const addr = payload.shippingAddress || {};
        for (const key of ADDRESS_FIELDS) {
            if (addr[key] === undefined) continue;
            const value = clean(addr[key], key === 'address' ? 500 : 120);
            if ((key === 'fullName' || key === 'phone' || key === 'address') && !value) {
                throw new AppError(400, `${key} cannot be empty.`);
            }
            if ((order.shippingAddress as any)[key] !== value) {
                (order.shippingAddress as any)[key] = value;
                changes.push(key);
            }
        }

        if (payload.note !== undefined) {
            const note = clean(payload.note, 1000);
            if (order.note !== note) { order.note = note; changes.push('note'); }
        }

        if (isAdmin) {
            if (payload.adminNote !== undefined) {
                const n = clean(payload.adminNote, 2000);
                if (order.adminNote !== n) { order.adminNote = n; changes.push('adminNote'); }
            }
            let moneyChanged = false;
            if (payload.shippingCost !== undefined) {
                const v = Number(payload.shippingCost);
                if (!Number.isFinite(v) || v < 0) throw new AppError(400, 'Shipping cost must be 0 or more.');
                if (order.shippingCost !== v) { order.shippingCost = v; moneyChanged = true; changes.push('shippingCost'); }
            }
            if (payload.discount !== undefined) {
                const v = Number(payload.discount);
                if (!Number.isFinite(v) || v < 0) throw new AppError(400, 'Discount must be 0 or more.');
                if (v > order.subtotal + order.shippingCost) throw new AppError(400, 'Discount cannot exceed the order amount.');
                if (order.discount !== v) { order.discount = v; moneyChanged = true; changes.push('discount'); }
            }
            if (moneyChanged) {
                if (order.paymentStatus === 'paid') {
                    throw new AppError(400, 'This order is already paid — its amount cannot be changed.');
                }
                order.total = Math.max(0, order.subtotal + order.shippingCost - order.discount);
            }
        }

        if (changes.length === 0) return order;

        order.timeline.push({
            status: order.status,
            note: `Order edited by ${label} (${changes.join(', ')})`,
            createdAt: new Date(),
        } as any);
        await order.save();
        if (changes.includes('shippingCost') || changes.includes('discount')) emitFinanceUpdate('order_edited');
        return order;
    },

    /** Permanently delete an order (stock is given back when it never left). */
    async deleteOrder(caller: Caller, id: string) {
        const { order } = await findScopedOrder(caller, id);
        const isAdmin = caller.role === 'admin';

        if (!isAdmin) {
            if (!PARTNER_DELETABLE.includes(order.status)) {
                throw new AppError(400, 'Only pending, confirmed or cancelled orders can be deleted. Ask the admin for others.');
            }
            if (order.paymentStatus === 'paid') {
                throw new AppError(400, 'This order is already paid — only the admin can delete it.');
            }
        }
        if (order.commissionSettled) {
            throw new AppError(400, 'Commission for this order is already paid out — cancel it instead of deleting.');
        }

        if (RESTOCK_STATUSES.includes(order.status)) {
            for (const item of order.items) {
                await Product.findByIdAndUpdate(item.product, {
                    $inc: { stock: item.quantity, totalSold: -item.quantity },
                });
            }
        }

        await Order.deleteOne({ _id: order._id });
        emitFinanceUpdate('order_deleted');
        return { _id: String(order._id), orderId: order.orderId };
    },
};

export default OrderManageService;
