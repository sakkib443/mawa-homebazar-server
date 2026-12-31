import { z } from 'zod';

const shopType = z.enum([
    'grocery',
    'pharmacy',
    'electronics',
    'cosmetics',
    'stationery',
    'hardware',
    'other',
]);

export const applyRetailerValidation = z.object({
    body: z.object({
        shopName: z.string().min(1, 'Shop name is required').max(120),
        ownerName: z.string().min(1, 'Owner name is required').max(120),
        shopType: shopType.optional(),
        phone: z.string().min(1, 'Phone is required'),
        whatsapp: z.string().optional(),
        address: z.string().min(1, 'Address is required').max(300),
        // District and division are derived from this, so they are not accepted.
        upazila: z.string().min(1, 'Upazila is required'),
        nid: z.string().optional(),
        nidImage: z.string().optional(),
        tradeLicense: z.string().optional(),
        tradeLicenseImage: z.string().optional(),
        shopImage: z.string().optional(),
    }),
});

/**
 * The admin adds a shop directly (no application). This also creates the
 * owner's login account, so their credentials are required too. The owner's
 * name on the profile is built from the first and last name.
 */
export const adminCreateRetailerValidation = z.object({
    body: applyRetailerValidation.shape.body.omit({ ownerName: true }).extend({
        upazila: z.string().regex(/^[0-9a-fA-F]{24}$/, 'Select an upazila'),
        ownerFirstName: z.string().trim().min(1, 'Owner first name is required').max(50),
        ownerLastName: z.string().trim().max(50).optional().default(''),
        ownerEmail: z.string().email('A valid owner email is required'),
        ownerPhone: z.string().optional().default(''),
        ownerPassword: z.string().min(6, 'Owner password must be at least 6 characters'),
        creditLimit: z.number().min(0).optional(),
    }),
});

/** Self-service edit. Territory, credit terms and approval fields are absent by design. */
export const updateMyRetailerValidation = z.object({
    body: applyRetailerValidation.shape.body.omit({ upazila: true }).partial(),
});

export const adminUpdateRetailerValidation = z.object({
    body: applyRetailerValidation.shape.body.partial().extend({
        creditLimit: z.number().min(0).optional(),
        creditUsed: z.number().min(0).optional(),
        status: z.enum(['pending', 'approved', 'suspended', 'rejected']).optional(),
        rejectionReason: z.string().optional(),
    }),
});

export const rejectRetailerValidation = z.object({
    body: z.object({
        rejectionReason: z.string().min(1, 'A rejection reason is required'),
    }),
});
