import React, { useState, useEffect } from 'react';
import QRCode from 'qrcode';
import { 
  ShieldCheck, Lock, CreditCard, Gift, ArrowRight, ArrowLeft, 
  ShoppingBag, Sparkles, CheckCircle, Smartphone, Building2, Banknote,
  Printer, QrCode, Plus, Minus, Trash2, MapPin
} from 'lucide-react';
import { supabase } from '../supabaseClient';
import { useCurrency } from '../hooks/useCurrency.jsx';

const INDIAN_STATES = [
  "Andaman and Nicobar Islands", "Andhra Pradesh", "Arunachal Pradesh", "Assam", "Bihar",
  "Chandigarh", "Chhattisgarh", "Dadra and Nagar Haveli and Daman and Diu", "Delhi", "Goa",
  "Gujarat", "Haryana", "Himachal Pradesh", "Jammu and Kashmir", "Jharkhand", "Karnataka",
  "Kerala", "Ladakh", "Lakshadweep", "Madhya Pradesh", "Maharashtra", "Manipur", "Meghalaya",
  "Mizoram", "Nagaland", "Odisha", "Puducherry", "Punjab", "Rajasthan", "Sikkim",
  "Tamil Nadu", "Telangana", "Tripura", "Uttar Pradesh", "Uttarakhand", "West Bengal"
];

const COUNTRY_CONFIGS = [
  { code: 'IN', name: 'India', postalLabel: 'PIN Code *', postalPlaceholder: '500070', postalRequired: true, stateLabel: 'State *' },
  { code: 'IE', name: 'Ireland', postalLabel: 'Eircode / Postal Code (Optional)', postalPlaceholder: 'e.g. D02 X285 (Optional)', postalRequired: false, stateLabel: 'County / Region *' },
  { code: 'AE', name: 'United Arab Emirates', postalLabel: 'Postal Code (Optional)', postalPlaceholder: 'Not required in UAE', postalRequired: false, stateLabel: 'Emirate *' },
  { code: 'US', name: 'United States', postalLabel: 'ZIP Code *', postalPlaceholder: '90210', postalRequired: true, stateLabel: 'State *' },
  { code: 'GB', name: 'United Kingdom', postalLabel: 'Postcode *', postalPlaceholder: 'SW1A 1AA', postalRequired: true, stateLabel: 'County / Region *' },
  { code: 'CA', name: 'Canada', postalLabel: 'Postal Code *', postalPlaceholder: 'M5V 2T6', postalRequired: true, stateLabel: 'Province *' },
  { code: 'AU', name: 'Australia', postalLabel: 'Postcode *', postalPlaceholder: '2000', postalRequired: true, stateLabel: 'State / Territory *' },
  { code: 'DE', name: 'Germany', postalLabel: 'Postal Code (PLZ) *', postalPlaceholder: '10115', postalRequired: true, stateLabel: 'State *' },
  { code: 'FR', name: 'France', postalLabel: 'Code Postal *', postalPlaceholder: '75001', postalRequired: true, stateLabel: 'Region *' },
  { code: 'SG', name: 'Singapore', postalLabel: 'Postal Code *', postalPlaceholder: '238859', postalRequired: true, stateLabel: 'District / Region' },
  { code: 'HK', name: 'Hong Kong', postalLabel: 'Postal Code (Optional)', postalPlaceholder: 'Not required in HK', postalRequired: false, stateLabel: 'District *' },
  { code: 'OTHER', name: 'Other Country', postalLabel: 'Postal / ZIP Code (Optional)', postalPlaceholder: 'Enter if applicable', postalRequired: false, stateLabel: 'State / Province / Region *' }
];

const UPI_APPS = [
  { id: 'phonepe', label: 'PhonePe', placeholder: 'yourmobile@ybl', img: '/video/phone_pe.png' },
  { id: 'gpay', label: 'Google Pay', placeholder: 'yourname@okicici', img: '/video/Google_pay.png' },
  { id: 'paytm', label: 'Paytm', placeholder: 'yourmobile@paytm', img: '/video/pay_tm.png' },
  { id: 'cred', label: 'CRED UPI', placeholder: 'yourname@axisb', badge: 'CRED' },
  { id: 'amazonpay', label: 'Amazon Pay', placeholder: 'yourmobile@apl', badge: 'Amazon Pay' },
  { id: 'bhim', label: 'BHIM UPI', placeholder: 'yourname@upi', img: '/video/bhim_pay.png' }
];

function matchIndianState(apiState) {
  if (!apiState) return null;
  const norm = apiState.trim().toLowerCase().replace('&', 'and');
  return INDIAN_STATES.find((s) => s.toLowerCase() === norm)
    || INDIAN_STATES.find((s) => norm.includes(s.toLowerCase()) || s.toLowerCase().includes(norm))
    || null;
}

export default function CheckoutPage({ 
  cartItems = [], 
  onUpdateQty,
  onRemoveItem,
  onClearCart, 
  onNavigate,
  appliedDiscount = 0,
  initialGiftMessage = '',
  onAddOrder,
  user 
}) {
  const { convertPrice, formatPrice } = useCurrency();
  const [currentStep, setCurrentStep] = useState(1); // 1: Address, 2: Shipping, 3: Payment, 4: Confirmation
  
  // Form State
  const [email, setEmail] = useState(user?.email || '');
  const [fullName, setFullName] = useState(user?.user_metadata?.full_name || '');
  useEffect(() => {
    if (user?.email) setEmail(user.email);
    if (user?.user_metadata?.full_name) setFullName(user.user_metadata.full_name);
  }, [user]);
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [apt, setApt] = useState('');
  const [city, setCity] = useState('');
  const [state, setState] = useState('Maharashtra');
  const [zip, setZip] = useState('');
  const [country, setCountry] = useState('India');
  const [pinLookupStatus, setPinLookupStatus] = useState(''); // '', 'loading', 'found', 'not_found'
  const [pinLookupText, setPinLookupText] = useState('');
  const [saveInfo, setSaveInfo] = useState(true);

  const selectedCountryConfig = COUNTRY_CONFIGS.find((c) => c.name === country) || COUNTRY_CONFIGS[COUNTRY_CONFIGS.length - 1];

  // Auto-reveal City, State & Country from PIN / Postal Code
  useEffect(() => {
    const trimmed = zip.trim();
    if (!trimmed) {
      setPinLookupStatus('');
      setPinLookupText('');
      return;
    }

    // 1. Indian 6-digit PIN lookup (works when India is selected, or auto-detects 6-digit Indian PIN)
    if (country === 'India' && /^\d{6}$/.test(trimmed)) {
      let cancelled = false;
      setPinLookupStatus('loading');
      setPinLookupText('Looking up PIN code...');
      fetch(`https://api.postalpincode.in/pincode/${trimmed}`)
        .then((r) => r.json())
        .then((data) => {
          if (cancelled) return;
          const record = Array.isArray(data) ? data[0] : null;
          const postOffice = record?.Status === 'Success' && record?.PostOffice?.[0];
          if (postOffice) {
            const resolvedCity = postOffice.Block && postOffice.Block !== 'NA'
              ? postOffice.District || postOffice.Block
              : (postOffice.District || postOffice.Region || '');
            const matchedState = matchIndianState(postOffice.State);
            if (resolvedCity) setCity(resolvedCity);
            if (matchedState) setState(matchedState);
            setCountry('India');
            setPinLookupStatus('found');
            setPinLookupText(`${resolvedCity}${matchedState ? `, ${matchedState}` : ''}, India`);
          } else {
            setPinLookupStatus('not_found');
            setPinLookupText('PIN code not found — please enter city & state manually.');
          }
        })
        .catch(() => {
          if (!cancelled) {
            setPinLookupStatus('');
            setPinLookupText('');
          }
        });
      return () => { cancelled = true; };
    }

    // 2. International postal lookup via Zippopotam (US, GB, CA, AU, DE, FR, etc.)
    const zippoSupported = ['US', 'GB', 'CA', 'AU', 'DE', 'FR'];
    if (zippoSupported.includes(selectedCountryConfig.code) && trimmed.length >= 3) {
      let cancelled = false;
      const timer = setTimeout(() => {
        const lookupKey = selectedCountryConfig.code === 'CA' || selectedCountryConfig.code === 'GB'
          ? trimmed.split(' ')[0]
          : trimmed;
        setPinLookupStatus('loading');
        setPinLookupText('Looking up postal code...');
        fetch(`https://api.zippopotam.us/${selectedCountryConfig.code.toLowerCase()}/${encodeURIComponent(lookupKey)}`)
          .then((r) => (r.ok ? r.json() : null))
          .then((data) => {
            if (cancelled) return;
            const place = data?.places?.[0];
            if (place) {
              const resolvedCity = place['place name'] || '';
              const resolvedState = place.state || '';
              if (resolvedCity) setCity(resolvedCity);
              if (resolvedState) setState(resolvedState);
              setPinLookupStatus('found');
              setPinLookupText(`${resolvedCity}${resolvedState ? `, ${resolvedState}` : ''}, ${selectedCountryConfig.name}`);
            } else {
              setPinLookupStatus('');
              setPinLookupText('');
            }
          })
          .catch(() => {
            if (!cancelled) {
              setPinLookupStatus('');
              setPinLookupText('');
            }
          });
      }, 450);
      return () => {
        cancelled = true;
        clearTimeout(timer);
      };
    }

    setPinLookupStatus('');
    setPinLookupText('');
  }, [zip, country, selectedCountryConfig.code, selectedCountryConfig.name]);

  // Shipping Method (mandatory selection — charges for Below 250gm only)
  const [shippingMethod, setShippingMethod] = useState(''); // '', 'standard', 'express', 'whiteglove'
  const [shippingError, setShippingError] = useState('');

  // Payment State
  const [paymentTab, setPaymentTab] = useState('upi'); // 'upi', 'card', 'netbanking', 'cod'
  const [upiId, setUpiId] = useState('');
  const [selectedUpiApp, setSelectedUpiApp] = useState('phonepe'); // 'phonepe' | 'gpay' | 'paytm' | 'cred' | 'amazonpay' | 'bhim'
  const [qrCodeUrl, setQrCodeUrl] = useState('');
  const [qrRevealed, setQrRevealed] = useState(false);
  const [cardNumber, setCardNumber] = useState('4532 •••• •••• 8912');
  const [cardName, setCardName] = useState('Patron Member');
  const [cardExp, setCardExp] = useState('11/28');
  const [cardCvc, setCardCvc] = useState('•••');
  const [selectedBank, setSelectedBank] = useState('HDFC Bank');

  // Promo Code
  const [promoCode, setPromoCode] = useState('');
  const [discountPercent, setDiscountPercent] = useState(appliedDiscount || 0);
  const [promoMessage, setPromoMessage] = useState('');
  const [giftNote, setGiftNote] = useState(initialGiftMessage || '');
  const [confirmedOrder, setConfirmedOrder] = useState(null);

  // Order placement state
  const [placingOrder, setPlacingOrder] = useState(false);
  const [orderError, setOrderError] = useState('');

  // Clear sign-in error automatically if user signs in
  useEffect(() => {
    if (user) {
      setOrderError('');
    }
  }, [user]);

  useEffect(() => {
    if (shippingMethod) {
      setShippingError('');
      setOrderError('');
    }
  }, [shippingMethod]);

  // Totals calculations
  const subtotal = cartItems.reduce((acc, item) => {
    const unitPrice = convertPrice(item.price, item.priceEur) ?? item.price;
    return acc + (unitPrice * item.quantity);
  }, 0);
  const FREE_SHIPPING_THRESHOLD = convertPrice(1499.00, 20.00) ?? 1499.00;
  const isFreeStandard = subtotal >= FREE_SHIPPING_THRESHOLD;
  
  const standardFee = convertPrice(99, 3) ?? 99;
  const expressFee = convertPrice(199, 6) ?? 199;
  const whitegloveFee = convertPrice(399, 12) ?? 399;

  let shippingCost = 0;
  if (shippingMethod === 'standard') shippingCost = isFreeStandard ? 0 : standardFee;
  if (shippingMethod === 'express') shippingCost = expressFee;
  if (shippingMethod === 'whiteglove') shippingCost = whitegloveFee;

  const discountAmount = (subtotal * discountPercent) / 100;
  const grandTotal = Math.max(0, subtotal - discountAmount + shippingCost);

  // Always compute INR total for NPCI UPI QR (cu=INR requires INR amount)
  const subtotalInr = cartItems.reduce((acc, item) => acc + ((item.price || 0) * item.quantity), 0);
  let shippingInr = 0;
  if (shippingMethod === 'standard') shippingInr = subtotalInr >= 1499 ? 0 : 99;
  if (shippingMethod === 'express') shippingInr = 199;
  if (shippingMethod === 'whiteglove') shippingInr = 399;
  const grandTotalInr = Math.max(0, subtotalInr - (subtotalInr * discountPercent) / 100 + shippingInr);

  const shippingOptions = [
    {
      value: 'standard',
      label: `Standard Pan-India Express (2-4 Days • Below 250gm) — ${isFreeStandard ? 'FREE' : formatPrice(standardFee)}`,
      shortLabel: `Standard Express (Below 250gm) — ${isFreeStandard ? 'FREE' : formatPrice(standardFee)}`
    },
    {
      value: 'express',
      label: `Air Express Priority (1-2 Days • Below 250gm) — ${formatPrice(expressFee)}`,
      shortLabel: `Air Express (Below 250gm) — ${formatPrice(expressFee)}`
    },
    {
      value: 'whiteglove',
      label: `White-Glove Gift Box & Wax Seal (Below 250gm) — ${formatPrice(whitegloveFee)}`,
      shortLabel: `White-Glove (Below 250gm) — ${formatPrice(whitegloveFee)}`
    }
  ];

  const handleContinueToPayment = () => {
    if (!shippingMethod) {
      setShippingError('Please select a shipping option (Below 250gm only) to continue.');
      return;
    }
    setShippingError('');
    setCurrentStep(3);
  };

  const handleGenerateQr = (e) => {
    setOrderError('');
    if (!shippingMethod) {
      const msg = 'Please select a mandatory shipping option (Below 250gm only).';
      setShippingError(msg);
      setOrderError(msg);
      return;
    }
    if (qrCodeUrl) {
      setQrRevealed(true);
      return;
    }
    handlePlaceOrder(e);
  };

  // Only generate direct VPA QR code when a real merchant UPI ID is configured via VITE_MERCHANT_UPI_ID
  const configuredMerchantUpiId = (import.meta.env.VITE_MERCHANT_UPI_ID || '').trim();
  const upiPayUri = configuredMerchantUpiId
    ? `upi://pay?pa=${encodeURIComponent(configuredMerchantUpiId)}&pn=${encodeURIComponent('Annette Pure')}&am=${grandTotalInr.toFixed(2)}&cu=INR&tn=AnnettePureOrder`
    : '';

  const [previewQrUrl, setPreviewQrUrl] = useState('');

  useEffect(() => {
    QRCode.toDataURL('https://annettepure.com/checkout', {
      width: 176,
      margin: 1,
      color: { dark: '#2D2A26', light: '#FFFFFF' }
    })
      .then((url) => setPreviewQrUrl(url))
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!upiPayUri) {
      setQrCodeUrl('');
      return;
    }
    QRCode.toDataURL(upiPayUri, {
      width: 176,
      margin: 1,
      color: { dark: '#2D2A26', light: '#FFFFFF' }
    })
      .then((url) => setQrCodeUrl(url))
      .catch((err) => console.error('QR generation failed:', err));
  }, [upiPayUri]);

   const [appliedCouponId, setAppliedCouponId] = useState(null);

  const handleApplyPromo = async (e) => {
    e.preventDefault();
    const clean = promoCode.trim().toUpperCase();

    const { data: coupon, error } = await supabase
      .from('coupons')
      .select('*')
      .eq('code', clean)
      .eq('is_active', true)
      .maybeSingle();

    if (error || !coupon) {
      setPromoMessage('Invalid or expired coupon code.');
      setDiscountPercent(0);
      setAppliedCouponId(null);
      return;
    }

    if (coupon.expiry_date && new Date(coupon.expiry_date) < new Date()) {
      setPromoMessage('This coupon has expired.');
      setDiscountPercent(0);
      setAppliedCouponId(null);
      return;
    }

    if (coupon.usage_limit && coupon.times_used >= coupon.usage_limit) {
      setPromoMessage('This coupon has reached its usage limit.');
      setDiscountPercent(0);
      setAppliedCouponId(null);
      return;
    }

    if (coupon.discount_type === 'percent') {
      setDiscountPercent(coupon.discount_value);
      setPromoMessage(`${coupon.discount_value}% discount applied!`);
    } else {
      // fixed-type coupons here are used for perks like free shipping (discount_value = 0)
      setDiscountPercent(0);
      setShippingMethod('standard');
      setPromoMessage('Free shipping activated!');
    }
    setAppliedCouponId(coupon.id);
  };
  const initiateRazorpayPayment = async () => {
    setOrderError('');

    if (!user) {
      setOrderError('Please sign in to complete your order.');
      return null;
    }

    setPlacingOrder(true);

    // Call the Edge Function to create a Razorpay order
    const { data: sessionData } = await supabase.auth.getSession();
    const accessToken = sessionData?.session?.access_token;

    const res = await fetch(
      `https://wkanwszulyoymgkimkwk.supabase.co/functions/v1/create-razorpay-order`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${accessToken}`
        },
        body: JSON.stringify({ amount: grandTotal })
      }
    );

    const razorpayOrder = await res.json();

    if (!res.ok || razorpayOrder.error) {
      console.error(razorpayOrder.error);
      setOrderError('Could not start payment. Please try again.');
      setPlacingOrder(false);
      return null;
    }

    return new Promise((resolve) => {
      const prefill = {
        name: fullName,
        email: email,
        contact: phone
      };
      if (paymentTab === 'upi' && upiId.trim()) {
        prefill.vpa = upiId.trim();
        prefill.method = 'upi';
      } else if (paymentTab === 'card') {
        prefill.method = 'card';
      } else if (paymentTab === 'netbanking') {
        prefill.method = 'netbanking';
      }

      const options = {
        key: import.meta.env.VITE_RAZORPAY_KEY_ID,
        amount: razorpayOrder.amount,
        currency: razorpayOrder.currency,
        name: 'Annette Pure',
        description: 'Handmade Soy Candles Order',
        order_id: razorpayOrder.id,
        prefill,
        theme: { color: '#2D2A26' },
        handler: function (response) {
          resolve(response); // { razorpay_payment_id, razorpay_order_id, razorpay_signature }
        },
        modal: {
          ondismiss: function () {
            setPlacingOrder(false);
            resolve(null);
          }
        }
      };

      const rzp = new window.Razorpay(options);
      rzp.open();
    });
  };
  const handlePlaceOrder = async (e) => {
    if (e && e.preventDefault) e.preventDefault();
    setOrderError('');

    if (!shippingMethod) {
      const msg = 'Please select a mandatory shipping option (Below 250gm only).';
      setShippingError(msg);
      setOrderError(msg);
      return;
    }

    if (!user) {
      setOrderError('Please sign in to complete the order.');
      return;
    }

    let paymentResult = null;
    const activeAppLabel = UPI_APPS.find((a) => a.id === selectedUpiApp)?.label || 'UPI';
    const methodLabels = {
      upi: upiId.trim() ? `${activeAppLabel} (${upiId.trim()})` : `${activeAppLabel} / QR (Razorpay)`,
      card: 'Credit / Debit Card (Razorpay)',
      netbanking: `NetBanking (${selectedBank})`,
      cod: 'Cash on Delivery (Pay on Arrival)'
    };
    const paymentMethodTitle = methodLabels[paymentTab] || 'Online Payment (Razorpay)';

    if (paymentTab !== 'cod') {
      paymentResult = await initiateRazorpayPayment();
      if (!paymentResult) {
        // Payment popup was closed or failed — stop here, don't save an order
        return;
      }
    } else {
      setPlacingOrder(true);
    }

    const orderNumber = `AP-IN-${Math.floor(100000 + Math.random() * 900000)}`;

    const shippingMethodTitle = shippingMethod === 'standard'
      ? 'Standard Pan-India Delivery (Below 250gm)'
      : (shippingMethod === 'express' ? 'Express Priority Air (Below 250gm)' : 'White-Glove Keepsake Box (Below 250gm)');

    // 1. Insert the order
    const { data: orderRow, error: orderInsertError } = await supabase
      .from('orders')
      .insert({
        user_id: user.id,
        order_number: orderNumber,
        status: paymentTab !== 'cod' ? 'paid' : 'pending_cod',
        razorpay_payment_id: paymentResult?.razorpay_payment_id || null,
        razorpay_order_id: paymentResult?.razorpay_order_id || null,
        subtotal,
        discount_amount: discountAmount,
        shipping_cost: shippingCost,
        total: grandTotal,
        shipping_name: fullName,
        shipping_phone: phone,
        shipping_address: `${address} ${apt}`.trim(),
        shipping_city: city,
        shipping_state: state,
        shipping_zip: zip,
        shipping_country: country,
        shipping_method: shippingMethodTitle,
        payment_method: paymentMethodTitle,
        gift_note: giftNote
      })
      .select()
      .single();

    if (orderInsertError) {
      console.error(orderInsertError);
      setOrderError('Something went wrong placing your order. Please try again.');
      setPlacingOrder(false);
      return;
    }

    // 2. Insert order items
    const itemRows = cartItems.map((item) => ({
      order_id: orderRow.id,
      product_id: item.id,
      product_title: item.title,
      sku: item.sku || null,
      quantity: item.quantity,
      price_at_purchase: item.price
    }));

    const { error: itemsError } = await supabase.from('order_items').insert(itemRows);

    if (itemsError) {
      console.error(itemsError);
      setOrderError('Order saved, but there was an issue saving items. Please contact support.');
      setPlacingOrder(false);
      return;
    }
      // Increment coupon usage if one was applied
    if (appliedCouponId) {
      await supabase.rpc('increment_coupon_usage', { coupon_id: appliedCouponId });
    }

    // 3. Build local confirmation object (same shape as before, for the receipt UI)
    const newOrder = {
      orderNumber,
      date: new Date().toLocaleDateString('en-IN', { month: 'short', day: 'numeric', year: 'numeric' }),
      status: 'Processing (Hand-Pouring Batch in Atelier)',
      items: [...cartItems],
      subtotal,
      discountAmount,
      shippingCost,
      tax: 0,
      total: grandTotal,
      shippingAddress: { name: fullName, phone, address: `${address} ${apt}`.trim(), city, state, zip, country },
      shippingMethodTitle,
      paymentMethodTitle,
      giftNote,
      estimatedDelivery: shippingMethod === 'express' ? '1 - 2 Business Days' : '2 - 4 Business Days'
    };

    setConfirmedOrder(newOrder);
    if (onAddOrder) onAddOrder(newOrder);
    if (onClearCart) onClearCart();
    setPlacingOrder(false);
    setCurrentStep(4);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };
    
  if (cartItems.length === 0 && currentStep !== 4) {
    return (
      <div className="checkout-empty-page">
        <div className="checkout-empty-card">
          <ShoppingBag size={56} strokeWidth={1} />
          <h2>Your Scent Bag is Empty</h2>
          <p>Please add candles to your bag before proceeding to checkout.</p>
          <button className="btn-luxury-cta" onClick={() => onNavigate('shop')}>
            Discover Collection &rarr;
          </button>
        </div>
      </div>
    );
  }

  if (currentStep === 4 && confirmedOrder) {
    return (
      <div className="order-confirmation-page">
        <div className="confirmation-container" style={{ paddingTop: '120px' }}>
          <div className="confirmation-header-card">
            <div className="confirm-icon-wrap">
              <CheckCircle size={44} className="confirm-icon" />
            </div>
            <span className="confirm-eyebrow">Order Confirmed</span>
            <h1 className="confirm-title">Thank You For Your Order!</h1>
            <p className="confirm-desc">
              Your order <strong>#{confirmedOrder.orderNumber}</strong> has been received by our atelier. We are carefully hand-pouring and preparing your botanical soy candles.
            </p>
            <span className="confirm-email-note">
              A detailed invoice and SMS tracking updates have been dispatched to <strong>{email}</strong> and <strong>{confirmedOrder.shippingAddress.phone}</strong>.
            </span>
          </div>

          <div className="confirmation-receipt-card">
            <div className="receipt-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div>
                <h3>Tax Invoice & Receipt &bull; #{confirmedOrder.orderNumber}</h3>
                <span className="receipt-date">{confirmedOrder.date}</span>
              </div>
              <button 
                type="button" 
                onClick={() => window.print()} 
                className="btn-luxury-outline"
                style={{ padding: '6px 14px', fontSize: '0.8rem', display: 'flex', alignItems: 'center', gap: '6px' }}
              >
                <Printer size={15} />
                <span>Print / Download PDF</span>
              </button>
            </div>

            <div className="receipt-items-list">
              {confirmedOrder.items.map((it, idx) => (
  <div className="receipt-item-row" key={idx} style={{ alignItems: 'center' }}>
    <img
      src={it.image}
      alt={it.title}
      className="receipt-item-thumb"
      style={{ width: '56px', height: '56px', objectFit: 'cover', borderRadius: '6px', flexShrink: 0 }}
    />
    <div className="receipt-item-meta">
      <h4 style={{ margin: '0 0 4px 0' }}>{it.title}</h4>
      {it.sku && <span style={{ display: 'block', fontSize: '0.75rem', color: '#8A8478' }}>SKU: {it.sku}</span>}
      <span>Qty: {it.quantity} &bull; {formatPrice(convertPrice(it.price, it.priceEur) ?? it.price)} each</span>
    </div>
    <span className="receipt-item-price">{formatPrice((convertPrice(it.price, it.priceEur) ?? it.price) * it.quantity)}</span>
  </div>
))}
            </div>

            <div className="receipt-totals-table">
              <div className="receipt-row">
                <span>Subtotal</span>
                <span>{formatPrice(confirmedOrder.subtotal)}</span>
              </div>
              {confirmedOrder.discountAmount > 0 && (
                <div className="receipt-row discount">
                  <span>Discount Applied</span>
                  <span>-{formatPrice(confirmedOrder.discountAmount)}</span>
                </div>
              )}
              <div className="receipt-row">
                <span>Shipping ({confirmedOrder.shippingMethodTitle})</span>
                <span>{confirmedOrder.shippingCost === 0 ? 'FREE' : formatPrice(confirmedOrder.shippingCost)}</span>
              </div>
              <div className="receipt-row">
                <span>GST (Included)</span>
                <span>{formatPrice(0)} (All Inclusive)</span>
              </div>
              <div className="receipt-row total-row">
                <span>Total Paid</span>
                <span>{formatPrice(confirmedOrder.total)}</span>
              </div>
            </div>

            <div className="receipt-address-box">
              <strong>Shipping Destination:</strong>
              <p>{confirmedOrder.shippingAddress.name} ({confirmedOrder.shippingAddress.phone})</p>
              <p>{confirmedOrder.shippingAddress.address}</p>
              <p>{confirmedOrder.shippingAddress.city}, {confirmedOrder.shippingAddress.state} - {confirmedOrder.shippingAddress.zip}, {confirmedOrder.shippingAddress.country}</p>
              <p><strong>Payment Method:</strong> {confirmedOrder.paymentMethodTitle}</p>
              {confirmedOrder.giftNote && (
                <p className="receipt-gift-text"><strong>Gift Note:</strong> "{confirmedOrder.giftNote}"</p>
              )}
            </div>
          </div>

          <div className="confirmation-actions-row">
            <button className="btn-luxury-cta" onClick={() => onNavigate('account', { tab: 'orders' })}>View in My Account & Track &rarr;</button>
            <button className="btn-luxury-outline" onClick={() => onNavigate('shop')}>Continue Shopping</button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="checkout-page">
      <div className="checkout-top-bar">
        <button onClick={() => onNavigate('home')} className="checkout-logo-link">
          <span className="logo-script-accent" style={{ fontSize: '2.6rem', top: '-10px' }}>A</span>
          <div className="logo-text-group" style={{ paddingLeft: '18px' }}>
            <span className="logo-wordmark" style={{ fontSize: '1.2rem' }}>ANNETTE PURE</span>
            <span className="logo-submark" style={{ fontSize: '0.48rem' }}>SECURE PAN-INDIA CHECKOUT</span>
          </div>
        </button>
        <div className="checkout-security-badge">
          <Lock size={14} />
          <span>256-Bit SSL Encrypted &bull; 100% Secure</span>
        </div>
      </div>

      <div className="checkout-layout">
        <div className="checkout-form-column">
          <div className="checkout-step-indicator">
            <button className={`step-bubble-btn ${currentStep >= 1 ? 'active' : ''}`} onClick={() => setCurrentStep(1)}>1. Address</button>
            <span className="step-arrow">&rarr;</span>
            <button className={`step-bubble-btn ${currentStep >= 2 ? 'active' : ''}`} onClick={() => setCurrentStep(2)}>2. Shipping</button>
            <span className="step-arrow">&rarr;</span>
            <button className={`step-bubble-btn ${currentStep >= 3 ? 'active' : ''}`} onClick={() => setCurrentStep(3)}>3. Payment</button>
          </div>

          {currentStep === 1 && (
            <div className="step-card">
              <h2 className="step-title">1. Contact & Shipping Destination ({country})</h2>
              <div className="form-grid-2">
                <div className="form-group">
                  <label>Email Address for Tracking Updates *</label>
                  <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} className="form-input" />
                </div>
                <div className="form-group">
                  <label>Mobile Number (For Delivery SMS) *</label>
                  <input type="tel" required value={phone} onChange={(e) => setPhone(e.target.value)} className="form-input" />
                </div>
              </div>
              <div className="form-group">
                <label>Recipient Full Name *</label>
                <input type="text" required value={fullName} onChange={(e) => setFullName(e.target.value)} className="form-input" />
              </div>
              <div className="form-group">
                <label>Street Address / Flat / Building *</label>
                <input type="text" required placeholder="e.g. 14 Altamount Road, Penthouse 8B" value={address} onChange={(e) => setAddress(e.target.value)} className="form-input" />
              </div>
              <div className="form-group">
                <label>Landmark / Area (Optional)</label>
                <input type="text" placeholder="e.g. Near Kemps Corner" value={apt} onChange={(e) => setApt(e.target.value)} className="form-input" />
              </div>

              {/* Country & PIN/Postal Code first — auto-reveals City, State & Country */}
              <div className="form-grid-2">
                <div className="form-group">
                  <label htmlFor="checkout-country">Country *</label>
                  <select
                    id="checkout-country"
                    value={country}
                    onChange={(e) => {
                      const nextCountry = e.target.value;
                      setCountry(nextCountry);
                      setPinLookupStatus('');
                      setPinLookupText('');
                      if (nextCountry === 'India') {
                        setState('Maharashtra');
                      } else {
                        setState('');
                      }
                    }}
                    className="form-input"
                  >
                    {COUNTRY_CONFIGS.map((c) => (
                      <option key={c.code} value={c.name}>{c.name}</option>
                    ))}
                  </select>
                </div>
                <div className="form-group">
                  <label htmlFor="checkout-postal">{selectedCountryConfig.postalLabel}</label>
                  <input
                    id="checkout-postal"
                    type="text"
                    required={selectedCountryConfig.postalRequired}
                    maxLength={country === 'India' ? 6 : 12}
                    placeholder={selectedCountryConfig.postalPlaceholder}
                    value={zip}
                    onChange={(e) => setZip(e.target.value)}
                    className="form-input"
                  />
                  {pinLookupText && (
                    <span className={`pin-lookup-hint ${pinLookupStatus}`}>
                      <MapPin size={12} />
                      <span>{pinLookupText}</span>
                    </span>
                  )}
                </div>
              </div>

              <div className="form-grid-2">
                <div className="form-group">
                  <label htmlFor="checkout-city">City / Town *</label>
                  <input
                    id="checkout-city"
                    type="text"
                    required
                    placeholder="Auto-filled from PIN or enter city"
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    className="form-input"
                  />
                </div>
                <div className="form-group">
                  <label htmlFor="checkout-state">{selectedCountryConfig.stateLabel}</label>
                  {country === 'India' ? (
                    <select
                      id="checkout-state"
                      value={state}
                      onChange={(e) => setState(e.target.value)}
                      className="form-input"
                    >
                      {INDIAN_STATES.map((st) => (<option key={st} value={st}>{st}</option>))}
                    </select>
                  ) : (
                    <input
                      id="checkout-state"
                      type="text"
                      required
                      placeholder={country === 'Ireland' ? 'e.g. Dublin, Cork' : 'Enter State / County / Region'}
                      value={state}
                      onChange={(e) => setState(e.target.value)}
                      className="form-input"
                    />
                  )}
                </div>
              </div>
              <div className="form-checkbox-row">
                <input type="checkbox" id="save-info" checked={saveInfo} onChange={(e) => setSaveInfo(e.target.checked)} />
                <label htmlFor="save-info">Save this address to my profile for fast 1-click checkout</label>
              </div>
              <div className="step-actions-row">
                <button type="button" className="btn-luxury-cta step-next-btn" onClick={() => setCurrentStep(2)}><span>Continue to Shipping Method</span><ArrowRight size={16} /></button>
              </div>
            </div>
          )}

          {currentStep === 2 && (
            <div className="step-card">
              <h2 className="step-title">2. Shipping Charges (Below 250gm only) *</h2>
              <div className="shipping-address-summary">
                <div><strong>Deliver to:</strong> {fullName || 'Recipient'} {phone ? `(${phone})` : ''}, {address} {apt}, {city}, {state} {zip ? `- ${zip}` : ''}, {country}</div>
                <button type="button" className="summary-edit-btn" onClick={() => setCurrentStep(1)}>Edit</button>
              </div>

              <div className="shipping-dropdown-panel">
                <label htmlFor="step2-shipping-select" className="shipping-dropdown-label">
                  Select Mandatory Shipping Charge (For Parcels Below 250gm Only) *
                </label>
                <select
                  id="step2-shipping-select"
                  required
                  value={shippingMethod}
                  onChange={(e) => setShippingMethod(e.target.value)}
                  className="form-input shipping-mandatory-select"
                >
                  <option value="">-- Select Shipping Charges (Below 250gm only) --</option>
                  {shippingOptions.map((opt) => (
                    <option key={opt.value} value={opt.value}>{opt.label}</option>
                  ))}
                </select>
                <p className="shipping-weight-note">
                  * Note: Listed shipping charges apply strictly to orders weighing <strong>below 250gm only</strong>.
                </p>
                {shippingError && (
                  <p className="checkout-blood-error" style={{ textAlign: 'left', marginTop: '8px' }} role="alert">
                    {shippingError}
                  </p>
                )}
              </div>

              <div className="step-actions-row checkout-pay-actions">
                <button type="button" className="btn-luxury-outline" onClick={() => setCurrentStep(1)}><ArrowLeft size={16} /><span>Back to Address</span></button>
                <button type="button" className="btn-luxury-cta" onClick={handleContinueToPayment}><span>Continue to Payment</span><ArrowRight size={16} /></button>
              </div>
            </div>
          )}

          {currentStep === 3 && (
            <div className="step-card vi-step-card">
              <h2 className="step-title">3. Secure Payment Method</h2>

              {/* Vi-Style Clean Two-Column Payment Split */}
              <div className="vi-payment-layout">
                <div className="vi-payment-sidebar" role="tablist" aria-label="Payment Methods">
                  <button
                    type="button"
                    role="tab"
                    aria-selected={paymentTab === 'upi'}
                    className={`vi-nav-item ${paymentTab === 'upi' ? 'active' : ''}`}
                    onClick={() => setPaymentTab('upi')}
                  >
                    <QrCode size={18} className="vi-nav-icon" />
                    <div className="vi-nav-text">
                      <span className="vi-nav-title">Pay by any UPI app</span>
                      <span className="vi-nav-sub">Scan and pay with UPI</span>
                    </div>
                  </button>

                  <button
                    type="button"
                    role="tab"
                    aria-selected={paymentTab === 'card'}
                    className={`vi-nav-item ${paymentTab === 'card' ? 'active' : ''}`}
                    onClick={() => setPaymentTab('card')}
                  >
                    <CreditCard size={18} className="vi-nav-icon" />
                    <div className="vi-nav-text">
                      <span className="vi-nav-title">Credit / Debit Card</span>
                      <span className="vi-nav-sub">VISA, Mastercard, Amex, RuPay &amp; more</span>
                    </div>
                  </button>

                  <button
                    type="button"
                    role="tab"
                    aria-selected={paymentTab === 'netbanking'}
                    className={`vi-nav-item ${paymentTab === 'netbanking' ? 'active' : ''}`}
                    onClick={() => setPaymentTab('netbanking')}
                  >
                    <Building2 size={18} className="vi-nav-icon" />
                    <div className="vi-nav-text">
                      <span className="vi-nav-title">Net Banking</span>
                      <span className="vi-nav-sub">Select from list of banks</span>
                    </div>
                  </button>

                  <button
                    type="button"
                    role="tab"
                    aria-selected={paymentTab === 'cod'}
                    className={`vi-nav-item ${paymentTab === 'cod' ? 'active' : ''}`}
                    onClick={() => setPaymentTab('cod')}
                  >
                    <Banknote size={18} className="vi-nav-icon" />
                    <div className="vi-nav-text">
                      <span className="vi-nav-title">Cash on Delivery</span>
                      <span className="vi-nav-sub">Pay on arrival or via UPI</span>
                    </div>
                  </button>
                </div>

                <div className="vi-payment-detail">
                  {paymentTab === 'upi' && (
                    <div className="vi-upi-panel">
                      <div className="vi-upi-header">
                        <div>
                          <h3 className="vi-detail-title">Scan &amp; pay with UPI</h3>
                          <ol className="vi-upi-steps">
                            <li>Open any UPI or banking app on your phone</li>
                            <li>Scan the QR code to pay</li>
                          </ol>
                        </div>
                        <div className="vi-scan-badge" aria-hidden="true">
                          <Smartphone size={28} strokeWidth={1.5} />
                        </div>
                      </div>

                      <div className="vi-qr-stage">
                        <div className="vi-qr-box">
                          {qrRevealed && qrCodeUrl ? (
                            <img src={qrCodeUrl} alt="Scan UPI QR Code to Pay" className="vi-qr-img" />
                          ) : (
                            <>
                              <img
                                src={previewQrUrl || qrCodeUrl}
                                alt="QR Code Preview"
                                className="vi-qr-img vi-qr-blurred"
                              />
                              <button
                                type="button"
                                className="vi-generate-qr-btn"
                                onClick={handleGenerateQr}
                                disabled={placingOrder}
                              >
                                {placingOrder ? 'Opening...' : 'Generate QR'}
                              </button>
                            </>
                          )}
                        </div>
                        <span className="vi-qr-caption">
                          {qrRevealed && qrCodeUrl
                            ? `Scan & pay ₹${grandTotalInr.toFixed(2)} via any UPI app`
                            : 'Click Generate QR for instant UPI scan'}
                        </span>
                      </div>

                      <div className="vi-upi-divider">
                        <span>OR PAY USING UPI ID</span>
                      </div>

                      <div className="gpay-phonepe-pills">
                        {UPI_APPS.map((app) => (
                          <button
                            key={app.id}
                            type="button"
                            className={`upi-app-pill ${selectedUpiApp === app.id ? 'selected' : ''}`}
                            onClick={() => setSelectedUpiApp(app.id)}
                          >
                            {app.img ? (
                              <img src={app.img} alt={app.label} />
                            ) : (
                              <span className="upi-app-text-badge">{app.badge}</span>
                            )}
                            <span>{app.label}</span>
                          </button>
                        ))}
                      </div>

                      <div className="form-group" style={{ marginBottom: 0 }}>
                        <label htmlFor="upi-id-input">
                          Enter Your {UPI_APPS.find((a) => a.id === selectedUpiApp)?.label || 'UPI'} ID (Optional)
                        </label>
                        <input
                          id="upi-id-input"
                          type="text"
                          placeholder={UPI_APPS.find((a) => a.id === selectedUpiApp)?.placeholder || 'yourname@okhdfcbank'}
                          value={upiId}
                          onChange={(e) => setUpiId(e.target.value)}
                          className="form-input"
                        />
                      </div>
                    </div>
                  )}

                  {paymentTab === 'card' && (
                    <div className="card-payment-form">
                      <div className="live-card-preview">
                        <div className="card-chip" /><span className="preview-card-number">{cardNumber || '•••• •••• •••• ••••'}</span>
                        <div className="preview-card-bottom">
                          <div><span className="preview-label">CARDHOLDER</span><span className="preview-val">{cardName || fullName || 'NAME'}</span></div>
                          <div><span className="preview-label">EXPIRES</span><span className="preview-val">{cardExp || 'MM/YY'}</span></div>
                        </div>
                      </div>
                      <div className="upi-apps-strip" style={{ marginBottom: '14px' }}>
                        <img src="/video/visa_card.png" alt="Visa" />
                        <img src="/video/Master_card.png" alt="Mastercard" />
                        <img src="/video/Ru_pay.png" alt="RuPay" />
                      </div>
                      <div className="form-group"><label>Card Number</label><input type="text" required placeholder="4532 •••• •••• 4242" value={cardNumber} onChange={(e) => setCardNumber(e.target.value)} className="form-input" /></div>
                      <div className="form-group"><label>Name on Card</label><input type="text" required placeholder="Name as printed on card" value={cardName} onChange={(e) => setCardName(e.target.value)} className="form-input" /></div>
                      <div className="form-grid-2">
                        <div className="form-group"><label>Expiration (MM/YY)</label><input type="text" required placeholder="12/28" value={cardExp} onChange={(e) => setCardExp(e.target.value)} className="form-input" /></div>
                        <div className="form-group"><label>Security CVV / CVC</label><input type="text" required placeholder="892" value={cardCvc} onChange={(e) => setCardCvc(e.target.value)} className="form-input" /></div>
                      </div>
                    </div>
                  )}

                  {paymentTab === 'netbanking' && (
                    <div className="card-payment-form">
                      <p className="upi-panel-heading" style={{ marginBottom: '12px' }}>
                        <strong>Select Your Bank for NetBanking</strong>
                      </p>
                      <div className="netbanking-quick-grid">
                        {['HDFC Bank', 'ICICI Bank', 'State Bank of India (SBI)', 'Axis Bank', 'Kotak Mahindra Bank', 'IndusInd Bank'].map((bank) => (
                          <button
                            key={bank}
                            type="button"
                            className={`netbanking-pill ${selectedBank === bank ? 'selected' : ''}`}
                            onClick={() => setSelectedBank(bank)}
                          >
                            {bank}
                          </button>
                        ))}
                      </div>
                      <div className="form-group" style={{ marginBottom: 0, marginTop: '14px' }}>
                        <label htmlFor="netbanking-select">Or Choose Another Bank</label>
                        <select
                          id="netbanking-select"
                          value={selectedBank}
                          onChange={(e) => setSelectedBank(e.target.value)}
                          className="form-input"
                        >
                          <option value="HDFC Bank">HDFC Bank</option>
                          <option value="ICICI Bank">ICICI Bank</option>
                          <option value="State Bank of India (SBI)">State Bank of India (SBI)</option>
                          <option value="Axis Bank">Axis Bank</option>
                          <option value="Kotak Mahindra Bank">Kotak Mahindra Bank</option>
                          <option value="IndusInd Bank">IndusInd Bank</option>
                          <option value="Yes Bank">Yes Bank</option>
                          <option value="Punjab National Bank (PNB)">Punjab National Bank (PNB)</option>
                          <option value="Bank of Baroda">Bank of Baroda</option>
                        </select>
                      </div>
                    </div>
                  )}

                  {paymentTab === 'cod' && (
                    <div className="card-payment-form">
                      <div style={{ background: '#FAF7F2', padding: '18px', borderRadius: '8px', border: '1px solid #E5DFD7' }}>
                        <p style={{ margin: '0 0 6px 0', fontSize: '0.9rem', color: '#2D2A26' }}><strong>Cash on Delivery:</strong> Pay via cash or courier UPI QR upon arrival at your doorstep.</p>
                        <span style={{ fontSize: '0.8rem', color: '#8A8478' }}>Verified delivery OTP required upon delivery.</span>
                      </div>
                    </div>
                  )}
                </div>
              </div>

              <div className="step-actions-row checkout-pay-actions">
                <button type="button" className="btn-luxury-outline" onClick={() => setCurrentStep(2)}>
                  <ArrowLeft size={16} />
                  <span>Back to Shipping</span>
                </button>
                <button type="button" className="btn-luxury-cta place-order-btn" onClick={handlePlaceOrder} disabled={placingOrder}>
                  <Lock size={15} />
                  <span>
                    {placingOrder
                      ? 'Processing Payment...'
                      : (paymentTab === 'cod'
                          ? `Confirm Order (COD) • ${formatPrice(grandTotal)}`
                          : `Pay Now • ${formatPrice(grandTotal)}`)}
                  </span>
                </button>
              </div>
              {orderError && (
                <p className="checkout-blood-error" role="alert">
                  {orderError}
                </p>
              )}
            </div>
          )}
        </div>

        <aside className="checkout-summary-column">
          <div className="summary-sticky-card">
            <h3 className="summary-title">Order Summary ({cartItems.reduce((a, b) => a + b.quantity, 0)})</h3>
            {isFreeStandard && (
              <div className="free-shipping-congrats"><Sparkles size={14} /><span>You've unlocked Complimentary Pan-India Shipping!</span></div>
            )}
            <div className="summary-items-list">
              {cartItems.map((item) => (
                <div className="summary-item summary-item-editable" key={item.id}>
                  <div className="summary-img-wrap">
                    <img src={item.image} alt={item.title} />
                    <span className="summary-item-qty">{item.quantity}</span>
                  </div>
                  <div className="summary-item-details">
                    <h4>{item.title}</h4>
                    <span>100% Soy &bull; 11 oz</span>
                    <div className="summary-qty-actions">
                      <div className="qty-selector summary-qty-selector">
                        <button
                          type="button"
                          className="qty-btn"
                          onClick={() => onUpdateQty && onUpdateQty(item.id, item.quantity - 1)}
                          aria-label={`Decrease quantity of ${item.title}`}
                        >
                          <Minus size={11} />
                        </button>
                        <span className="qty-val">{item.quantity}</span>
                        <button
                          type="button"
                          className="qty-btn"
                          onClick={() => onUpdateQty && onUpdateQty(item.id, item.quantity + 1)}
                          aria-label={`Increase quantity of ${item.title}`}
                        >
                          <Plus size={11} />
                        </button>
                      </div>
                      <button
                        type="button"
                        className="summary-remove-btn"
                        onClick={() => onRemoveItem && onRemoveItem(item.id)}
                        aria-label={`Remove ${item.title}`}
                        title="Remove item"
                      >
                        <Trash2 size={13} />
                        <span>Remove</span>
                      </button>
                    </div>
                  </div>
                  <span className="summary-item-price">{formatPrice((convertPrice(item.price, item.priceEur) ?? item.price) * item.quantity)}</span>
                </div>
              ))}
            </div>
            <div className="summary-gift-box">
              <label><Gift size={14} /> Complimentary Handwritten Gift Note</label>
              <textarea rows={2} placeholder="Include a message for the recipient..." value={giftNote} onChange={(e) => setGiftNote(e.target.value)} className="gift-textarea" />
            </div>
            <form onSubmit={handleApplyPromo} className="summary-coupon-form">
              <input type="text" placeholder="Promo code (e.g. WELCOME10)" value={promoCode} onChange={(e) => setPromoCode(e.target.value)} className="coupon-input" />
              <button type="submit" className="coupon-btn">Apply</button>
            </form>
            {promoMessage && (<p className={`coupon-feedback ${discountPercent > 0 ? 'success' : 'error'}`}>{promoMessage}</p>)}
            <div className="summary-shipping-select-box">
              <label htmlFor="summary-shipping-select" className="summary-shipping-label">
                Shipping Charges (Below 250gm only) *
              </label>
              <select
                id="summary-shipping-select"
                required
                value={shippingMethod}
                onChange={(e) => setShippingMethod(e.target.value)}
                className={`form-input summary-shipping-select ${!shippingMethod ? 'unselected' : ''}`}
              >
                <option value="">-- Select Shipping (Below 250gm only) * --</option>
                {shippingOptions.map((opt) => (
                  <option key={opt.value} value={opt.value}>{opt.shortLabel}</option>
                ))}
              </select>
              <span className="summary-shipping-weight-hint">* Charges apply for parcels below 250gm only</span>
            </div>
            <div className="summary-totals-breakdown">
              <div className="summary-row"><span>Subtotal</span><span>{formatPrice(subtotal)}</span></div>
              {discountPercent > 0 && (<div className="summary-row discount"><span>VIP Discount ({discountPercent}%)</span><span>-{formatPrice(discountAmount)}</span></div>)}
              <div className="summary-row">
                <span>Shipping (Below 250gm)</span>
                <span>
                  {!shippingMethod
                    ? <em className="shipping-required-tag">Required *</em>
                    : (shippingCost === 0 ? 'FREE' : formatPrice(shippingCost))}
                </span>
              </div>
              <div className="summary-row"><span>GST (Included)</span><span>{formatPrice(0)}</span></div>
              <div className="summary-row total-row"><span>Total Due</span><span>{formatPrice(grandTotal)}</span></div>
            </div>
            <div className="summary-guarantee-note"><ShieldCheck size={16} /><span>Happiness Guarantee & Complimentary Exchanges</span></div>
          </div>
        </aside>
      </div>
    </div>
  );
}
