import React, { useState, useEffect } from 'react';
import { 
  ShieldCheck, Lock, CreditCard, Truck, Gift, ArrowRight, ArrowLeft, 
  ShoppingBag, Sparkles, CheckCircle, Smartphone, Building2, Banknote,
  Printer, Download, QrCode
} from 'lucide-react';
import { supabase } from '../supabaseClient';
import { useCurrency } from '../hooks/useCurrency.jsx';

const INDIAN_STATES = [
  "Andhra Pradesh", "Assam", "Bihar", "Chandigarh", "Chhattisgarh", "Delhi",
  "Goa", "Gujarat", "Haryana", "Himachal Pradesh", "Jammu and Kashmir", "Jharkhand",
  "Karnataka", "Kerala", "Madhya Pradesh", "Maharashtra", "Odisha", "Punjab",
  "Rajasthan", "Tamil Nadu", "Telangana", "Uttar Pradesh", "Uttarakhand", "West Bengal"
];

export default function CheckoutPage({ 
  cartItems = [], 
  onClearCart, 
  onNavigate,
  appliedDiscount = 0,
  initialGiftMessage = '',
  onAddOrder,
  user 
}) {
  const { currency, convertPrice, formatPrice } = useCurrency();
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
  const [saveInfo, setSaveInfo] = useState(true);

  // Shipping Method
  const [shippingMethod, setShippingMethod] = useState('standard'); // 'standard', 'express', 'whiteglove'

  // Payment State
  const [paymentTab, setPaymentTab] = useState('online'); // 'online' (Razorpay UPI/Cards/NetBanking), 'cod'
  const [upiId, setUpiId] = useState('patron@okhdfcbank');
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
      const options = {
        key: import.meta.env.VITE_RAZORPAY_KEY_ID,
        amount: razorpayOrder.amount,
        currency: razorpayOrder.currency,
        name: 'Annette Pure',
        description: 'Handmade Soy Candles Order',
        order_id: razorpayOrder.id,
        prefill: {
          name: fullName,
          email: email,
          contact: phone
        },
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
    e.preventDefault();

    let paymentResult = null;
    let paymentMethodTitle = 'Online Payment (Razorpay - UPI / Cards / NetBanking)';

    if (paymentTab === 'online') {
      paymentResult = await initiateRazorpayPayment();
      if (!paymentResult) {
        // Payment popup was closed or failed — stop here, don't save an order
        return;
      }
    } else {
      // Cash on Delivery
      paymentMethodTitle = 'Cash on Delivery (Pay on Arrival)';
    }

    const orderNumber = `AP-IN-${Math.floor(100000 + Math.random() * 900000)}`;

    const shippingMethodTitle = shippingMethod === 'standard'
      ? 'Standard Pan-India Delivery (2-4 Days)'
      : (shippingMethod === 'express' ? 'Express Priority Air (1-2 Days)' : 'White-Glove Keepsake Box & Wax Seal');

    // 1. Insert the order
    const { data: orderRow, error: orderInsertError } = await supabase
      .from('orders')
      .insert({
        user_id: user.id,
        order_number: orderNumber,
        status: paymentTab === 'online' ? 'paid' : 'pending_cod',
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
              <h2 className="step-title">1. Contact & Shipping Destination (India)</h2>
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
              <div className="form-grid-3">
                <div className="form-group">
                  <label>City *</label>
                  <input type="text" required value={city} onChange={(e) => setCity(e.target.value)} className="form-input" />
                </div>
                <div className="form-group">
                  <label>State *</label>
                  <select value={state} onChange={(e) => setState(e.target.value)} className="form-input">
                    {INDIAN_STATES.map((st) => (<option key={st} value={st}>{st}</option>))}
                  </select>
                </div>
                <div className="form-group">
                  <label>PIN Code *</label>
                  <input type="text" required maxLength={6} placeholder="400026" value={zip} onChange={(e) => setZip(e.target.value)} className="form-input" />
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
              <h2 className="step-title">2. Choose Delivery Speed</h2>
              <div className="shipping-address-summary">
                <div><strong>Deliver to:</strong> {fullName} ({phone}), {address} {apt}, {city}, {state} - {zip}, {country}</div>
                <button className="summary-edit-btn" onClick={() => setCurrentStep(1)}>Edit</button>
              </div>
              <div className="shipping-methods-list">
                <div className={`shipping-option-card ${shippingMethod === 'standard' ? 'selected' : ''}`} onClick={() => setShippingMethod('standard')}>
                  <div className="shipping-radio"><div className={`radio-dot ${shippingMethod === 'standard' ? 'active' : ''}`} /></div>
                  <div className="shipping-details">
                    <div className="shipping-title-row"><strong>Standard Pan-India Express (2-4 Business Days)</strong><span className="shipping-price-tag">{isFreeStandard ? 'FREE' : formatPrice(standardFee)}</span></div>
                    <p>Eco-friendly carbon-neutral surface & air shipping in protective recycled paper cushioning.</p>
                  </div>
                </div>
                <div className={`shipping-option-card ${shippingMethod === 'express' ? 'selected' : ''}`} onClick={() => setShippingMethod('express')}>
                  <div className="shipping-radio"><div className={`radio-dot ${shippingMethod === 'express' ? 'active' : ''}`} /></div>
                  <div className="shipping-details">
                    <div className="shipping-title-row"><strong>Blue Dart / Delhivery Air Express Priority (1-2 Days)</strong><span className="shipping-price-tag">{formatPrice(expressFee)}</span></div>
                    <p>Guaranteed 1-2 business day expedited air cargo delivery with real-time GPS tracking.</p>
                  </div>
                </div>
                <div className={`shipping-option-card ${shippingMethod === 'whiteglove' ? 'selected' : ''}`} onClick={() => setShippingMethod('whiteglove')}>
                  <div className="shipping-radio"><div className={`radio-dot ${shippingMethod === 'whiteglove' ? 'active' : ''}`} /></div>
                  <div className="shipping-details">
                    <div className="shipping-title-row"><strong>White-Glove Luxury Delivery + Keepsake Gold Foil Box & Wax Seal</strong><span className="shipping-price-tag">{formatPrice(whitegloveFee)}</span></div>
                    <p>Signature embossed presentation box, hand-stamped wax seal, and priority handling.</p>
                  </div>
                </div>
              </div>
              <div className="step-actions-row">
                <button type="button" className="btn-luxury-outline" onClick={() => setCurrentStep(1)}><ArrowLeft size={16} /><span>Back to Address</span></button>
                <button type="button" className="btn-luxury-cta" onClick={() => setCurrentStep(3)}><span>Continue to Payment</span><ArrowRight size={16} /></button>
              </div>
            </div>
          )}

          {currentStep === 3 && (
            <div className="step-card">
              <h2 className="step-title">3. Secure Payment Method</h2>
              
              <div className="payment-tabs-row" style={{ gridTemplateColumns: '1fr 1fr' }}>
                <button 
                  type="button" 
                  className={`payment-tab-btn ${paymentTab === 'online' ? 'active' : ''}`} 
                  onClick={() => setPaymentTab('online')}
                >
                  <Smartphone size={17} />
                  <span>UPI / Cards / NetBanking</span>
                </button>
                <button 
                  type="button" 
                  className={`payment-tab-btn ${paymentTab === 'cod' ? 'active' : ''}`} 
                  onClick={() => setPaymentTab('cod')}
                >
                  <Banknote size={17} />
                  <span>Cash on Delivery</span>
                </button>
              </div>

              {paymentTab === 'online' && (
                <div className="card-payment-form">
                  <div className="upi-payment-box" style={{ background: '#FAF7F2', padding: '20px', borderRadius: '10px', border: '1px solid #E5DFD7', marginBottom: '18px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '12px' }}>
                      <span style={{ background: '#2D2A26', color: '#fff', borderRadius: '4px', padding: '4px 8px', fontSize: '0.75rem', fontWeight: 600 }}>SECURED BY RAZORPAY</span>
                      <span style={{ fontSize: '0.8rem', color: '#686256' }}>Instant UPI QR, GPay, PhonePe, Cards, NetBanking</span>
                    </div>

                    <p style={{ margin: '0 0 14px 0', fontSize: '0.92rem', color: '#2D2A26', lineHeight: 1.5 }}>
                      When you click <strong>Proceed to Pay</strong>, the secure Razorpay window will open where you can:
                    </p>

                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))', gap: '10px', marginTop: '10px' }}>
                      <div style={{ background: '#fff', padding: '10px', borderRadius: '6px', border: '1px solid #ECE6DD', textAlign: 'center' }}>
                        <QrCode size={20} color="#B8925A" style={{ margin: '0 auto 4px' }} />
                        <div style={{ fontSize: '0.75rem', fontWeight: 600, color: '#2D2A26' }}>Scan UPI QR</div>
                        <div style={{ fontSize: '0.68rem', color: '#8A8478' }}>Any UPI App</div>
                      </div>
                      <div style={{ background: '#fff', padding: '10px', borderRadius: '6px', border: '1px solid #ECE6DD', textAlign: 'center' }}>
                        <Smartphone size={20} color="#B8925A" style={{ margin: '0 auto 4px' }} />
                        <div style={{ fontSize: '0.75rem', fontWeight: 600, color: '#2D2A26' }}>GPay / PhonePe</div>
                        <div style={{ fontSize: '0.68rem', color: '#8A8478' }}>Direct UPI Intent</div>
                      </div>
                      <div style={{ background: '#fff', padding: '10px', borderRadius: '6px', border: '1px solid #ECE6DD', textAlign: 'center' }}>
                        <CreditCard size={20} color="#B8925A" style={{ margin: '0 auto 4px' }} />
                        <div style={{ fontSize: '0.75rem', fontWeight: 600, color: '#2D2A26' }}>Credit / Debit</div>
                        <div style={{ fontSize: '0.68rem', color: '#8A8478' }}>Visa, MC, RuPay</div>
                      </div>
                      <div style={{ background: '#fff', padding: '10px', borderRadius: '6px', border: '1px solid #ECE6DD', textAlign: 'center' }}>
                        <Building2 size={20} color="#B8925A" style={{ margin: '0 auto 4px' }} />
                        <div style={{ fontSize: '0.75rem', fontWeight: 600, color: '#2D2A26' }}>NetBanking</div>
                        <div style={{ fontSize: '0.68rem', color: '#8A8478' }}>50+ Indian Banks</div>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {paymentTab === 'cod' && (
                <div className="card-payment-form">
                  <div style={{ background: '#FAF7F2', padding: '18px', borderRadius: '8px', border: '1px solid #E5DFD7', marginBottom: '18px' }}>
                    <p style={{ margin: '0 0 6px 0', fontSize: '0.9rem', color: '#2D2A26' }}><strong>Cash on Delivery:</strong> Pay via cash or courier UPI QR upon arrival at your doorstep.</p>
                    <span style={{ fontSize: '0.8rem', color: '#8A8478' }}>Verified delivery OTP required upon delivery.</span>
                  </div>
                </div>
              )}

              <div className="step-actions-row">
                <button type="button" className="btn-luxury-outline" onClick={() => setCurrentStep(2)}><ArrowLeft size={16} /><span>Back to Shipping</span></button>
                <button type="button" className="btn-luxury-cta place-order-btn" onClick={handlePlaceOrder} disabled={placingOrder}>
                  <Lock size={15} />
                  <span>
                    {placingOrder 
                      ? 'Processing Payment...' 
                      : (paymentTab === 'online' 
                          ? `Pay Now with Razorpay • ${formatPrice(grandTotal)}` 
                          : `Confirm Order (COD) • ${formatPrice(grandTotal)}`)}
                  </span>
                </button>
                {orderError && (
                  <p style={{ color: '#B33A3A', fontSize: '0.85rem', marginTop: '8px' }}>{orderError}</p>
                )}
              </div>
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
                <div className="summary-item" key={item.id}>
                  <div className="summary-img-wrap"><img src={item.image} alt={item.title} /><span className="summary-item-qty">{item.quantity}</span></div>
                  <div className="summary-item-details"><h4>{item.title}</h4><span>100% Soy &bull; 11 oz</span></div>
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
            <div className="summary-totals-breakdown">
              <div className="summary-row"><span>Subtotal</span><span>{formatPrice(subtotal)}</span></div>
              {discountPercent > 0 && (<div className="summary-row discount"><span>VIP Discount ({discountPercent}%)</span><span>-{formatPrice(discountAmount)}</span></div>)}
              <div className="summary-row"><span>Shipping</span><span>{shippingCost === 0 ? 'FREE' : formatPrice(shippingCost)}</span></div>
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
