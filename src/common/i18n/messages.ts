import { Locale } from './locale';

/**
 * Bilingual message templates.
 *
 * Every user-visible message the API produces — validation, business rules,
 * authentication, CSRF — lives here in both languages, keyed by a short
 * identifier. The services and DTOs call `msg(key, params)` and never embed a
 * literal sentence, which is what lets one request speak English and the next
 * speak Arabic without a second copy of the business logic.
 *
 * Placeholders are `{name}` and are substituted from the `params` object. A
 * missing parameter is left as-is rather than throwing: a cosmetic defect is
 * better than a 500 on a validation error.
 */
type Bilingual = { en: string; ar: string };

export const MESSAGES = {
  // ── Generic ────────────────────────────────────────────────────────────────
  'validation.failed': { en: 'Validation failed', ar: 'فشل التحقق من صحة البيانات' },
  'notFound.product': { en: 'Product not found', ar: 'المنتج غير موجود' },
  'notFound.category': { en: 'Category not found', ar: 'التصنيف غير موجود' },
  'notFound.supplier': { en: 'Supplier not found', ar: 'المورّد غير موجود' },
  'notFound.expense': { en: 'Expense not found', ar: 'المصروف غير موجود' },
  'notFound.expenseCategory': { en: 'Expense category not found', ar: 'تصنيف المصاريف غير موجود' },
  'notFound.purchase': { en: 'Purchase not found', ar: 'عملية الشراء غير موجودة' },
  'notFound.purchaseReturn': { en: 'Purchase return not found', ar: 'مرتجع الشراء غير موجود' },
  'notFound.sale': { en: 'Sale not found', ar: 'عملية البيع غير موجودة' },
  'notFound.saleReturn': { en: 'Sale return not found', ar: 'مرتجع البيع غير موجود' },
  'notFound.productImage': {
    en: 'The image does not exist for this product',
    ar: 'الصورة غير موجودة لهذا المنتج',
  },

  // ── Auth / session ─────────────────────────────────────────────────────────
  'auth.invalidCredentials': {
    en: 'Incorrect username or password',
    ar: 'اسم المستخدم أو كلمة المرور غير صحيحة',
  },
  'auth.sessionInvalid': { en: 'The session is not valid', ar: 'الجلسة غير صالحة' },
  'auth.sessionExpired': { en: 'The session is no longer valid', ar: 'الجلسة لم تعد صالحة' },
  'auth.usernameTaken': {
    en: 'This username is already taken',
    ar: 'اسم المستخدم هذا مستخدم بالفعل',
  },
  'auth.usernameTakenDetail': {
    en: 'This username is already taken — choose another.',
    ar: 'اسم المستخدم هذا مستخدم بالفعل — اختر اسماً آخر.',
  },
  'auth.currentPasswordRequired': {
    en: 'The current password is required',
    ar: 'كلمة المرور الحالية مطلوبة',
  },
  'auth.currentPasswordRequiredDetail': {
    en: 'Enter your current password to change it.',
    ar: 'أدخل كلمة المرور الحالية لتغييرها.',
  },
  'auth.currentPasswordWrong': {
    en: 'The current password is incorrect',
    ar: 'كلمة المرور الحالية غير صحيحة',
  },
  'auth.currentPasswordWrongDetail': {
    en: 'The current password is incorrect.',
    ar: 'كلمة المرور الحالية غير صحيحة.',
  },

  // ── CSRF ───────────────────────────────────────────────────────────────────
  'csrf.badOrigin': { en: 'The request origin is not allowed', ar: 'مصدر الطلب غير مسموح' },
  'csrf.badReferer': { en: 'The referrer origin is not allowed', ar: 'مصدر الإحالة غير مسموح' },
  'csrf.missingToken': {
    en: 'The CSRF token is missing or invalid',
    ar: 'رمز الحماية (CSRF) مفقود أو غير صالح',
  },

  // ── Uploads ────────────────────────────────────────────────────────────────
  'uploads.timeout': {
    en: 'The image upload timed out (10 seconds). Please try again.',
    ar: 'انتهت مهلة رفع الصورة (10 ثوانٍ). حاول مرة أخرى.',
  },

  // ── Stock ledger ───────────────────────────────────────────────────────────
  'report.invalidRange': {
    en: 'The end date must be on or after the start date.',
    ar: 'يجب ألا يسبق تاريخ النهاية تاريخ البداية.',
  },
  'report.invalidZone': { en: 'Use a valid time zone.', ar: 'اختر منطقة زمنية صحيحة.' },
  'stock.invalidKey': {
    en: 'Use a request key with 1–128 letters, digits, dots, colons, underscores or hyphens.',
    ar: 'استخدم مفتاح طلب من 1 إلى 128 حرفًا لاتينيًا أو رقمًا أو نقطة أو نقطتين أو شرطة.',
  },
  'stock.quantityLimit': {
    en: 'The resulting stock exceeds the maximum quantity of 2,147,483,647.',
    ar: 'ستتجاوز كمية المخزون الحد الأقصى وهو 2,147,483,647.',
  },
  'stock.amountLimit': {
    en: 'A transaction amount cannot exceed 9,999,999,999.99.',
    ar: 'لا يمكن أن تتجاوز قيمة العملية 9,999,999,999.99.',
  },
  'stock.keyConflict': {
    en: 'This request key was already used for another operation. Review the original transaction.',
    ar: 'استُخدم مفتاح الطلب هذا في عملية أخرى. راجع العملية الأصلية.',
  },
  'product.costChanged': {
    en: 'The product cost changed while you were editing. Reload the product and review the new cost.',
    ar: 'تغيرت تكلفة المنتج أثناء التعديل. أعد تحميل المنتج وراجع التكلفة الجديدة.',
  },
  'stock.increaseRequiresPositive': {
    en: 'An increase movement requires a positive quantity',
    ar: 'حركة الزيادة تتطلب كمية موجبة',
  },
  'stock.decreaseRequiresPositive': {
    en: 'A decrease movement requires a positive quantity',
    ar: 'حركة النقصان تتطلب كمية موجبة',
  },
  'stock.mustChangeQuantity': {
    en: 'A stock movement must change the quantity',
    ar: 'يجب أن تغيّر حركة المخزون الكمية',
  },
  'stock.insufficient': {
    en: 'Not enough stock for “{name}”. Available: {available}, requested: {requested}.',
    ar: 'لا يتوفر مخزون كافٍ لـ «{name}». المتوفر: {available}، المطلوب: {requested}.',
  },

  // ── Products ───────────────────────────────────────────────────────────────
  'product.categoryMissing': {
    en: 'The selected category does not exist',
    ar: 'التصنيف المحدَّد غير موجود',
  },
  'product.skuTaken': {
    en: 'Product code “{sku}” is already used by another product',
    ar: 'رمز المنتج «{sku}» مستخدم بالفعل في منتج آخر',
  },
  'product.deleteBlocked': {
    en: '“{name}” has stock movements or transaction history. Deactivate it instead to keep that history.',
    ar: 'للمنتج «{name}» حركات مخزون أو معاملات سابقة. عطّله للحفاظ على السجل.',
  },
  'product.imageNotOwned': {
    en: 'One or more images do not belong to this product',
    ar: 'صورة واحدة أو أكثر لا تنتمي إلى هذا المنتج',
  },

  // ── Categories ─────────────────────────────────────────────────────────────
  'category.deleteBlocked': {
    en: 'Move all products out of “{name}” before deleting the category. The current product count is {count}.',
    ar: 'انقل المنتجات من التصنيف «{name}» قبل حذفه. عدد المنتجات المرتبطة به هو {count}.',
  },

  // ── Suppliers ──────────────────────────────────────────────────────────────
  'supplier.deleteBlocked': {
    en: 'Purchase history prevents deleting “{name}” (purchase count {count}). Deactivate the supplier to hide it from new purchases.',
    ar: 'لا يمكن حذف المورّد «{name}» لارتباطه بسجل المشتريات (عدد العمليات {count}). عطّله لإخفائه من المشتريات الجديدة.',
  },

  // ── Expenses ───────────────────────────────────────────────────────────────
  'expenseCategory.duplicate': {
    en: 'An expense category named “{name}” already exists',
    ar: 'يوجد تصنيف مصاريف بالاسم «{name}» مسبقاً',
  },
  'expenseCategory.deleteBlocked': {
    en: 'You can only delete an empty expense category. The expense count for “{name}” is {count}.',
    ar: 'يمكن حذف تصنيف المصاريف الفارغ فقط. عدد المصاريف المرتبطة بالتصنيف «{name}» هو {count}.',
  },
  'expense.categoryMissing': {
    en: 'The selected expense category does not exist',
    ar: 'تصنيف المصاريف المحدَّد غير موجود',
  },
  'expense.uncategorized': { en: 'Uncategorized', ar: 'غير مصنّف' },

  // ── Purchases ──────────────────────────────────────────────────────────────
  'purchase.supplierMissing': {
    en: 'The selected supplier does not exist',
    ar: 'المورّد المحدَّد غير موجود',
  },
  'purchase.duplicateProduct': {
    en: 'The same product cannot appear on more than one line of a purchase. Combine the quantities on one line.',
    ar: 'لا يمكن أن يظهر المنتج نفسه في أكثر من بند في عملية الشراء. اجمع الكميات في بند واحد.',
  },
  'purchase.productsMissing': {
    en: 'One or more products could not be found ({count} missing).',
    ar: 'تعذّر العثور على منتج واحد أو أكثر ({count} مفقود).',
  },
  'purchaseReturn.duplicateProduct': {
    en: 'The same product cannot appear on more than one line of the return.',
    ar: 'لا يمكن أن يظهر المنتج نفسه في أكثر من بند في المرتجع.',
  },
  'purchaseReturn.productNotInPurchase': {
    en: 'A return line refers to a product that is not on this purchase.',
    ar: 'أحد بنود المرتجع يشير إلى منتج غير موجود في عملية الشراء هذه.',
  },
  'purchaseReturn.tooMany': {
    en: 'You requested {requested}. The remaining returnable quantity for this purchase is {available} of {original}.',
    ar: 'الكمية المطلوبة {requested}. الكمية المتبقية للإرجاع من هذه العملية {available} من أصل {original}.',
  },
  'purchaseReturn.movementLabel': {
    en: '{name} (purchase return)',
    ar: '{name} (مرتجع شراء)',
  },

  // ── Sales ──────────────────────────────────────────────────────────────────
  'sale.duplicateProduct': {
    en: 'The same product cannot appear on more than one line of a sale. Combine the quantities on one line.',
    ar: 'لا يمكن أن يظهر المنتج نفسه في أكثر من بند في عملية البيع. اجمع الكميات في بند واحد.',
  },
  'sale.productsMissing': {
    en: 'One or more products could not be found ({count} missing).',
    ar: 'تعذّر العثور على منتج واحد أو أكثر ({count} مفقود).',
  },
  'sale.productInactive': {
    en: '“{name}” is inactive and cannot be sold.',
    ar: '«{name}» معطّل ولا يمكن بيعه.',
  },
  'sale.insufficientStock': {
    en: 'Available: {available} × “{name}”, requested: {requested}.',
    ar: 'المتوفر {available} × «{name}»، والمطلوب {requested}.',
  },
  'sale.cannotComplete': {
    en: 'The sale cannot be completed:\n• {problems}',
    ar: 'لا يمكن إتمام عملية البيع:\n• {problems}',
  },
  'saleReturn.duplicateProduct': {
    en: 'The same product cannot appear on more than one line of the return.',
    ar: 'لا يمكن أن يظهر المنتج نفسه في أكثر من بند في المرتجع.',
  },
  'saleReturn.productNotInSale': {
    en: 'A return line refers to a product that is not on this sale.',
    ar: 'أحد بنود المرتجع يشير إلى منتج غير موجود في عملية البيع هذه.',
  },
  'saleReturn.tooMany': {
    en: 'You requested {requested}. The remaining returnable quantity for this sale is {available} of {original}.',
    ar: 'الكمية المطلوبة {requested}. الكمية المتبقية للإرجاع من هذه العملية {available} من أصل {original}.',
  },

  // ── Inventory ──────────────────────────────────────────────────────────────
  'inventory.alreadyMatches': {
    en: 'The system already shows {counted} for “{name}” — there is nothing to adjust.',
    ar: 'رصيد النظام مطابق بالفعل للجرد {counted} لـ «{name}». لا يوجد ما يُعدَّل.',
  },
  'inventory.openingStockReason': {
    en: 'Opening stock recorded when the product was created',
    ar: 'مخزون افتتاحي مسجّل عند إنشاء المنتج',
  },

  // ── Reports ────────────────────────────────────────────────────────────────
  'report.unknownSupplier': { en: 'Unknown supplier', ar: 'مورّد غير معروف' },
  'report.deletedProduct': { en: 'Deleted product', ar: 'منتج محذوف' },
  'report.defaultUnit': { en: 'piece', ar: 'قطعة' },

  // ── Validation: generic field rules ────────────────────────────────────────
  'validation.nameRequired': { en: 'Name is required', ar: 'الاسم مطلوب' },
  'validation.translationRequired': {
    en: 'Enter a value in English, Arabic, or both.',
    ar: 'أدخل قيمة بالعربية أو بالإنجليزية أو باللغتين.',
  },
  'validation.translationText': { en: 'Enter text.', ar: 'أدخل نصاً.' },
  'validation.nameMustBeString': { en: 'Name must be text', ar: 'الاسم يجب أن يكون نصاً' },
  'validation.nameTooShort': {
    en: 'Name is too short (minimum 2 characters)',
    ar: 'الاسم قصير جداً (الحد الأدنى 2 حرف)',
  },
  'validation.nameTooLong100': {
    en: 'Name is too long (maximum 100 characters)',
    ar: 'الاسم طويل جداً (الحد 100 حرف)',
  },
  'validation.nameTooLong150': {
    en: 'Name is too long (maximum 150 characters)',
    ar: 'الاسم طويل جداً (الحد 150 حرف)',
  },
  'validation.nameTooLong200': {
    en: 'Name is too long (maximum 200 characters)',
    ar: 'الاسم طويل جداً (الحد 200 حرف)',
  },
  'validation.categoryInvalid': { en: 'Category is invalid', ar: 'التصنيف غير صالح' },
  'validation.skuTooLong': {
    en: 'Product code is too long (maximum 60 characters)',
    ar: 'رمز المنتج طويل جداً (الحد 60 حرف)',
  },
  'validation.brandTooLong': {
    en: 'Brand is too long (maximum 100 characters)',
    ar: 'العلامة التجارية طويلة جداً (الحد 100 حرف)',
  },
  'validation.descriptionTooLong300': {
    en: 'Description is too long (maximum 300 characters)',
    ar: 'الوصف طويل جداً (الحد 300 حرف)',
  },
  'validation.descriptionTooLong2000': {
    en: 'Description is too long (maximum 2000 characters)',
    ar: 'الوصف طويل جداً (الحد 2000 حرف)',
  },
  'validation.descriptionTooLong4000': {
    en: 'Description is too long (maximum 4000 characters)',
    ar: 'الوصف طويل جداً (الحد 4000 حرف)',
  },
  'validation.descriptionTooShort': {
    en: 'Description is too short (minimum 2 characters)',
    ar: 'الوصف قصير جداً (الحد الأدنى 2 حرف)',
  },
  'validation.descriptionMustBeString': {
    en: 'Description must be text',
    ar: 'الوصف يجب أن يكون نصاً',
  },
  'validation.unitTooLong': {
    en: 'Unit of sale is too long (maximum 20 characters)',
    ar: 'وحدة البيع طويلة جداً (الحد 20 حرف)',
  },
  'validation.minimumStockInt': {
    en: 'Reorder level must be a whole number',
    ar: 'يجب أن يكون حد إعادة الطلب عدداً صحيحاً',
  },
  'validation.minimumStockMin': {
    en: 'Reorder level cannot be less than zero',
    ar: 'الحد الأدنى لحد إعادة الطلب صفر',
  },
  'validation.defaultMinimumStockInt': {
    en: 'The default reorder level must be a whole number',
    ar: 'يجب أن يكون حد إعادة الطلب الافتراضي عدداً صحيحاً',
  },
  'validation.defaultMinimumStockMin': {
    en: 'The default reorder level cannot be less than zero',
    ar: 'الحد الأدنى لحد إعادة الطلب الافتراضي صفر',
  },
  'validation.isActiveBoolean': {
    en: 'Active status must be true or false',
    ar: 'حالة التفعيل يجب أن تكون صحيحاً أو خاطئاً',
  },
  'validation.sortOrderInt': {
    en: 'Display order must be a whole number',
    ar: 'يجب أن يكون ترتيب العرض عدداً صحيحاً',
  },
  'validation.sortOrderMin': {
    en: 'Display order cannot be less than zero',
    ar: 'الحد الأدنى لترتيب العرض صفر',
  },
  'validation.imageUrlMustBeString': {
    en: 'Image URL must be text',
    ar: 'رابط الصورة يجب أن يكون نصاً',
  },
  'validation.imageUrlTooLong': {
    en: 'Image URL is too long (maximum 500 characters)',
    ar: 'رابط الصورة طويل جداً (الحد 500 حرف)',
  },
  'validation.imageUrlInvalid': {
    en: 'Invalid image URL — use a full URL starting with https://',
    ar: 'رابط الصورة غير صالح — استخدم رابطاً كاملاً يبدأ بـ https://',
  },
  'validation.imagePublicIdMustBeString': {
    en: 'Image ID must be text',
    ar: 'معرّف الصورة يجب أن يكون نصاً',
  },
  'validation.imagePublicIdTooLong': {
    en: 'Image ID is too long (maximum 255 characters)',
    ar: 'معرّف الصورة طويل جداً (الحد 255 حرف)',
  },
  'validation.imagePublicIdInvalid': {
    en: 'Invalid image ID',
    ar: 'معرّف الصورة غير صالح',
  },
  'validation.imageIdsInvalid': {
    en: 'Images must contain valid IDs',
    ar: 'الصور يجب أن تحتوي على معرّفات صالحة',
  },

  // ── Validation: auth ───────────────────────────────────────────────────────
  'validation.usernameMustBeString': {
    en: 'Username must be text',
    ar: 'اسم المستخدم يجب أن يكون نصاً',
  },
  'validation.usernameRequired': {
    en: 'Username is required',
    ar: 'اسم المستخدم مطلوب',
  },
  'validation.usernameTooLong': {
    en: 'Username is too long (maximum 60 characters)',
    ar: 'اسم المستخدم طويل جداً (الحد 60 حرف)',
  },
  'validation.passwordMustBeString': {
    en: 'Password must be text',
    ar: 'كلمة المرور يجب أن تكون نصاً',
  },
  'validation.passwordRequired': {
    en: 'Password is required',
    ar: 'كلمة المرور مطلوبة',
  },
  'validation.passwordTooLong': {
    en: 'Password is too long (maximum 128 characters)',
    ar: 'كلمة المرور طويلة جداً (الحد 128 حرف)',
  },
  'validation.currentPasswordMustBeString': {
    en: 'Current password must be text',
    ar: 'كلمة المرور الحالية يجب أن تكون نصاً',
  },
  'validation.newPasswordMustBeString': {
    en: 'New password must be text',
    ar: 'كلمة المرور الجديدة يجب أن تكون نصاً',
  },
  'validation.newPasswordTooShort': {
    en: 'New password is too short (minimum 8 characters)',
    ar: 'كلمة المرور الجديدة قصيرة جداً (الحد الأدنى 8 أحرف)',
  },
  'validation.newPasswordTooLong': {
    en: 'New password is too long (maximum 128 characters)',
    ar: 'كلمة المرور الجديدة طويلة جداً (الحد 128 حرف)',
  },

  // ── Validation: suppliers / expenses / inventory ───────────────────────────
  'validation.phoneTooLong': {
    en: 'Phone is too long (maximum 30 characters)',
    ar: 'الهاتف طويل جداً (الحد 30 حرف)',
  },
  'validation.addressTooLong': {
    en: 'Address is too long (maximum 300 characters)',
    ar: 'العنوان طويل جداً (الحد 300 حرف)',
  },
  'validation.notesTooLong': {
    en: 'Notes are too long (maximum 1000 characters)',
    ar: 'الملاحظات طويلة جداً (الحد 1000 حرف)',
  },
  'validation.reasonMustBeString': {
    en: 'Reason must be text',
    ar: 'السبب يجب أن يكون نصاً',
  },
  'validation.reasonTooShort': {
    en: 'Reason is too short (minimum 3 characters)',
    ar: 'السبب قصير جداً (الحد الأدنى 3 حرف)',
  },
  'validation.reasonTooLong': {
    en: 'Reason is too long (maximum 300 characters)',
    ar: 'السبب طويل جداً (الحد 300 حرف)',
  },
  'validation.productInvalid': { en: 'Product is invalid', ar: 'المنتج غير صالح' },
  'validation.supplierInvalid': { en: 'Supplier is invalid', ar: 'المورّد غير صالح' },
  'validation.expenseCategoryInvalid': {
    en: 'Expense category is invalid',
    ar: 'تصنيف المصروف غير صالح',
  },

  // ── Validation: documents (dates, lines) ───────────────────────────────────
  'validation.startDateIsoExample': {
    en: 'Start date must be in ISO-8601 format, e.g. 2026-09-01T00:00:00.000Z',
    ar: 'تاريخ البداية يجب أن يكون بتنسيق ISO-8601، مثل 2026-09-01T00:00:00.000Z',
  },
  'validation.endDateIsoExample': {
    en: 'End date must be in ISO-8601 format, e.g. 2026-09-30T23:59:59.999Z',
    ar: 'تاريخ النهاية يجب أن يكون بتنسيق ISO-8601، مثل 2026-09-30T23:59:59.999Z',
  },
  'validation.startDateIso': {
    en: 'Start date must be in ISO-8601 format',
    ar: 'تاريخ البداية يجب أن يكون بتنسيق ISO-8601',
  },
  'validation.endDateIso': {
    en: 'End date must be in ISO-8601 format',
    ar: 'تاريخ النهاية يجب أن يكون بتنسيق ISO-8601',
  },
  'validation.saleDateIsoExample': {
    en: 'Sale date must be in ISO-8601 format, e.g. 2026-09-16T09:00:00.000Z',
    ar: 'تاريخ البيع يجب أن يكون بتنسيق ISO-8601، مثل 2026-09-16T09:00:00.000Z',
  },
  'validation.purchaseDateIsoExample': {
    en: 'Purchase date must be in ISO-8601 format, e.g. 2026-09-16T09:00:00.000Z',
    ar: 'تاريخ الشراء يجب أن يكون بتنسيق ISO-8601، مثل 2026-09-16T09:00:00.000Z',
  },
  'validation.returnDateIso': {
    en: 'Return date must be in ISO-8601 format',
    ar: 'تاريخ الإرجاع يجب أن يكون بتنسيق ISO-8601',
  },
  'validation.expenseDateIso': {
    en: 'Expense date must be in ISO-8601 format',
    ar: 'تاريخ المصروف يجب أن يكون بتنسيق ISO-8601',
  },
  'validation.chartStartDateIso': {
    en: 'Chart start date must be in ISO-8601 format',
    ar: 'تاريخ بداية المخطط يجب أن يكون بتنسيق ISO-8601',
  },
  'validation.chartEndDateIso': {
    en: 'Chart end date must be in ISO-8601 format',
    ar: 'تاريخ نهاية المخطط يجب أن يكون بتنسيق ISO-8601',
  },
  'validation.notesTooLong1000': {
    en: 'Notes are too long (maximum 1000 characters)',
    ar: 'الملاحظات طويلة جداً (الحد 1000 حرف)',
  },
  'validation.itemsMustBeArray': {
    en: 'Line items must be a list',
    ar: 'البنود يجب أن تكون قائمة',
  },
  'validation.purchaseNeedsLine': {
    en: 'A purchase must contain at least one line',
    ar: 'يجب أن تحتوي عملية الشراء على بند واحد على الأقل',
  },
  'validation.purchaseMaxLines': {
    en: 'A purchase cannot contain more than 200 lines',
    ar: 'لا يمكن أن تحتوي عملية الشراء على أكثر من 200 بند',
  },
  'validation.returnNeedsLine': {
    en: 'A return must contain at least one line',
    ar: 'يجب أن تحتوي عملية الإرجاع على بند واحد على الأقل',
  },
  'validation.saleNeedsLine': {
    en: 'A sale must contain at least one line',
    ar: 'يجب أن تحتوي عملية البيع على بند واحد على الأقل',
  },
  'validation.saleMaxLines': {
    en: 'A sale cannot contain more than 200 lines',
    ar: 'لا يمكن أن تحتوي عملية البيع على أكثر من 200 بند',
  },

  // ── Validation: pagination / filters ───────────────────────────────────────
  'validation.pageInt': {
    en: 'Page number must be a whole number',
    ar: 'يجب أن يكون رقم الصفحة عدداً صحيحاً',
  },
  'validation.pageMin': {
    en: 'Page number must be at least 1',
    ar: 'يجب أن يكون رقم الصفحة 1 على الأقل',
  },
  'validation.pageSizeInt': {
    en: 'Number of items per page must be a whole number',
    ar: 'يجب أن يكون عدد العناصر في الصفحة عدداً صحيحاً',
  },
  'validation.pageSizeMin': {
    en: 'Number of items per page must be at least 1',
    ar: 'يجب أن يكون عدد العناصر في الصفحة 1 على الأقل',
  },
  'validation.pageSizeMax': {
    en: 'The number of items per page cannot exceed {max}',
    ar: 'عدد العناصر في الصفحة لا يتجاوز {max}',
  },
  'validation.stockStatusEnum': {
    en: 'Stock status must be one of: {values}',
    ar: 'حالة المخزون يجب أن تكون أحد القيم: {values}',
  },
  'validation.sortByEnum': {
    en: 'Sort field must be one of: {values}',
    ar: 'الترتيب حسب يجب أن يكون أحد القيم: {values}',
  },
  'validation.sortOrderEnum': {
    en: 'Sort direction must be asc or desc',
    ar: 'اتجاه الترتيب يجب أن يكون asc أو desc',
  },
  'validation.movementTypeEnum': {
    en: 'Movement type must be one of: {values}',
    ar: 'نوع الحركة يجب أن يكون أحد القيم: {values}',
  },
  'validation.publicSortEnum': {
    en: 'Sort field must be one of: {values}',
    ar: 'الترتيب حسب يجب أن يكون أحد القيم: {values}',
  },
  'validation.utcOffsetInt': {
    en: 'Timezone offset must be a whole number',
    ar: 'يجب أن يكون فرق التوقيت عدداً صحيحاً',
  },
  'validation.utcOffsetRange': {
    en: 'Timezone offset must be between -720 and 840',
    ar: 'فرق التوقيت يجب أن يكون بين -720 و 840',
  },

  // ── Validation: settings ───────────────────────────────────────────────────
  'validation.storeNameTooLong': {
    en: 'Store name is too long (maximum 120 characters)',
    ar: 'اسم المتجر طويل جداً (الحد 120 حرف)',
  },
  'validation.taglineTooLong': {
    en: 'Tagline is too long (maximum 160 characters)',
    ar: 'الشعار المختصر طويل جداً (الحد 160 حرف)',
  },
  'validation.whatsappFormat': {
    en: 'WhatsApp number must be 7 to 15 digits including the country code, e.g. 96170123456 (digits only)',
    ar: 'رقم واتساب يجب أن يتكون من 7 إلى 15 رقماً مع رمز الدولة، مثل 96170123456 (أرقام فقط)',
  },
  'validation.emailTooLong': {
    en: 'Email address is too long (maximum 160 characters)',
    ar: 'البريد الإلكتروني طويل جداً (الحد 160 حرف)',
  },
  'validation.openingHoursTooLong': {
    en: 'Opening hours are too long (maximum 200 characters)',
    ar: 'ساعات العمل طويلة جداً (الحد 200 حرف)',
  },
  'validation.currencyCodeFormat': {
    en: 'Currency code must be 3 letters, e.g. USD',
    ar: 'رمز العملة يجب أن يكون مكوناً من 3 أحرف، مثل USD',
  },
  'validation.currencySymbolTooLong': {
    en: 'Currency symbol is too long (maximum 5 characters)',
    ar: 'رمز العملة المكتوب طويل جداً (الحد 5 حرف)',
  },

  // ── Misc validation from custom decorators ─────────────────────────────────
  'validation.moneyInvalid': { en: 'Enter a valid amount', ar: 'أدخل مبلغاً صالحاً' },
  'validation.moneyPositive': {
    en: 'Enter a positive amount with at most {whole} whole digits and {scale} decimal places',
    ar: 'أدخل مبلغاً موجباً بحد أقصى {whole} أرقام قبل الفاصلة و{scale} بعد الفاصلة',
  },
  'validation.moneyNonnegative': {
    en: 'Enter zero or a positive amount with at most {whole} whole digits and {scale} decimal places',
    ar: 'أدخل صفراً أو مبلغاً موجباً بحد أقصى {whole} أرقام قبل الفاصلة و{scale} بعد الفاصلة',
  },
  'validation.countInvalid': {
    en: 'Enter zero or a positive whole number',
    ar: 'أدخل صفراً أو عدداً صحيحاً موجباً',
  },
  'validation.quantityLimit': {
    en: 'The maximum quantity is 2,147,483,647',
    ar: 'الحد الأقصى للكمية هو 2,147,483,647',
  },
  'validation.moneyTooManyDecimals': {
    en: 'Use at most {scale} decimal places',
    ar: 'استخدم {scale} خانات عشرية كحد أقصى',
  },
  'validation.quantityInvalid': {
    en: 'Enter a positive whole number',
    ar: 'أدخل عدداً صحيحاً موجباً',
  },
} as const satisfies Record<string, Bilingual>;

export type MessageKey = keyof typeof MESSAGES;

/**
 * Resolve one message in the given locale, substituting `{placeholder}` values.
 */
export function formatMessage(
  key: MessageKey,
  locale: Locale,
  params?: Record<string, string | number>,
): string {
  const entry = MESSAGES[key] as Bilingual;
  let text = locale === 'ar' ? entry.ar : entry.en;

  if (params) {
    for (const [name, value] of Object.entries(params)) {
      text = text.replaceAll(`{${name}}`, String(value));
    }
  }

  return text;
}
