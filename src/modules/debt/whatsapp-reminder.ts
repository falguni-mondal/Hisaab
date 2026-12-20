import { formatCurrency } from "@/lib/money";
import type { NumberingLocale, Paise } from "@/types/hisaab";

export type ReminderLanguage = "en" | "hi" | "bn";

export function buildWhatsAppReminderUrl(params: {
  phone: string;
  contactName: string;
  pendingPaise: Paise;
  upiId?: string;
  language: ReminderLanguage;
  locale: NumberingLocale;
}): string {
  const digits = params.phone.replace(/\D/g, "");
  // Default Indian country code (+91) if user entered a 10-digit mobile number
  const normalizedPhone = digits.length === 10 ? `91${digits}` : digits;
  const amount = formatCurrency(params.pendingPaise, { locale: params.locale });
  const upiLine = params.upiId?.trim()
    ? `\nUPI ID: ${params.upiId.trim()}`
    : "";

  let message = "";
  if (params.language === "hi") {
    message = `नमस्ते ${params.contactName} जी,\nयह एक विनम्र अनुस्मारक है कि आपका ${amount} का बकाया अभी बाकी है। कृपया सुविधा अनुसार भुगतान कर दें।${upiLine}\nधन्यवाद!`;
  } else if (params.language === "bn") {
    message = `নমস্কার ${params.contactName},\nএকটি বিনীত স্মরণ — আপনার কাছে ${amount} বকেয়া রয়েছে। অনুগ্রহ করে সুবিধামতো পরিশোধ করে দেবেন।${upiLine}\nধন্যবাদ!`;
  } else {
    message = `Hi ${params.contactName},\nJust a polite reminder regarding the pending balance of ${amount}. Please settle at your convenience.${upiLine}\nThank you!`;
  }

  const encoded = encodeURIComponent(message);
  return normalizedPhone
    ? `https://wa.me/${normalizedPhone}?text=${encoded}`
    : `https://wa.me/?text=${encoded}`;
}