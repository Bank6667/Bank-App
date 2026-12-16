import { useCallback, useEffect, useMemo, useState, type FormEvent, type CSSProperties } from 'react';
import {
  Activity, ArrowDownLeft, ArrowLeftRight, ArrowUpRight, Bell, Check, Info, Sun, Moon,
  ChevronDown, CircleHelp, LayoutDashboard, LogOut, Menu, MessageCircle,
  Paperclip, Plus, RefreshCw, Send, Settings, ShieldCheck, Trash2, Users, Wallet, X
} from 'lucide-react';
import { isSupabaseConfigured, supabase, simulatorAction } from './lib/supabase';


type Profile = { id: string; role: 'admin' | 'customer'; display_name: string; email: string | null; username?: string | null; avatar_url?: string | null; avatar_display_url?: string | null; phone?: string | null; address?: string | null; country_name?: string | null; country_code?: string | null; demo_pin_set_at?: string | null; welcome_seen_at?: string | null };
type Account = { id: string; user_id: string; created_at?: string; display_account_name: string; bank_display_name: string; bank_logo_url?: string | null; bank_banner_url?: string | null; brand_primary_color?: string; brand_secondary_color?: string; currency_code: string; country_name?: string; country_code?: string; simulated_balance: number; account_suffix: string; account_number?: string | null; account_type?: string; account_status?: string; transfer_approved?: boolean; branch_name?: string | null; branch_address?: string | null; support_phone?: string | null; support_email?: string | null; website_url?: string | null; cardholder_name?: string | null; card_last4?: string | null; card_expiry?: string | null; card_status?: string; card_image_url?: string | null };
type Tx = { id: string; description: string; amount: number; direction: 'in'|'out'; status: string; occurred_at: string; currency_code?: string; sender_name?: string | null; is_visible?: boolean; hidden_at?: string | null; hidden_by?: string | null };
type Notice = { id: string; title: string; body: string; read_at: string | null; created_at: string; transaction_id?: string | null };
type Conversation = { id: string; customer_id: string; status: string; last_message_at: string; customer?: Profile };
type Message = { id: string; sender_id: string; body: string; created_at: string; attachment_path?: string | null; attachment_mime_type?: string | null; attachment_name?: string | null; attachment_url?: string | null };
const money = (amount: number, currency = 'NGN') => {
  const code = /^[A-Z]{3}$/.test(currency) ? currency : 'NGN';
  try { return new Intl.NumberFormat('en-NG', { style: 'currency', currency: code, maximumFractionDigits: 2 }).format(Number(amount || 0)); }
  catch { return code + ' ' + new Intl.NumberFormat('en-NG', { maximumFractionDigits: 2 }).format(Number(amount || 0)); }
};
const dateText = (value: string) => new Date(value).toLocaleString();
const customerNotificationBody = (body: string) => body
  .replace(/\bYou received\s+(?:(?:US\$|[$€£₦])\s*)?(?:[A-Z]{3}\s*)?[\d,]+(?:\.\d{1,2})?\s*(?:[A-Z]{3})?\s+from\b/i, 'You received a payment from')
  .replace(/(?:(?:US\$|[$€£₦])\s*)?(?:[A-Z]{3}\s*)?[\d,]+(?:\.\d{1,2})?\s*(?:[A-Z]{3})?\s+was deducted for\b/i, 'A debit was recorded for')
  .replace(/\bfor\s+(?:(?:US\$|[$€£₦])\s*)?(?:[A-Z]{3}\s*)?[\d,]+(?:\.\d{1,2})?\s*(?:[A-Z]{3})?\s+has been added\b/i, 'has been added')
  .replace(/(?:US\$|[$€£₦])\s*[\d,]+(?:\.\d{1,2})?/g, '')
  .replace(/\b(?:NGN|USD|GBP|EUR|CAD|AUD|JPY|CNY|INR|ZAR|CHF|AED|SGD|KES|GHS)\s*[\d,]+(?:\.\d{1,2})?\b/gi, '')
  .replace(/\b[\d,]+(?:\.\d{1,2})?\s*(?:NGN|USD|GBP|EUR|CAD|AUD|JPY|CNY|INR|ZAR|CHF|AED|SGD|KES|GHS)\b/gi, '')
  .replace(/\s{2,}/g, ' ')
  .trim();
const localDateTimeInput = () => { const d = new Date(); const pad = (n:number) => String(n).padStart(2,'0'); return `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`; };
const isValidIban = (value: string) => {
  const iban = value.replace(/\s/g, '').toUpperCase();
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/.test(iban)) return false;
  const rearranged = iban.slice(4) + iban.slice(0, 4);
  let remainder = 0;
  for (const char of rearranged) {
    const digits = /[A-Z]/.test(char) ? String(char.charCodeAt(0) - 55) : char;
    for (const digit of digits) remainder = (remainder * 10 + Number(digit)) % 97;
  }
  return remainder === 1;
};

export default function App() {
  const [sessionUser, setSessionUser] = useState<any>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [booting, setBooting] = useState(true);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loginUsername, setLoginUsername] = useState('');
  const [loginCode, setLoginCode] = useState('');
  const [legacyLogin, setLegacyLogin] = useState(false);
  const [loginBusy, setLoginBusy] = useState(false);
  const [error, setError] = useState('');
  const [tab, setTab] = useState('overview');
  const [account, setAccount] = useState<Account | null>(null);
  const [transactions, setTransactions] = useState<Tx[]>([]);
  const [adminTransactions, setAdminTransactions] = useState<Tx[]>([]);
  const [adminNotifications, setAdminNotifications] = useState<Notice[]>([]);
  const [adminTransactionsLoading, setAdminTransactionsLoading] = useState(false);
  const [notifications, setNotifications] = useState<Notice[]>([]);
  const [customers, setCustomers] = useState<(Profile & { account?: Account })[]>([]);
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [activeConversation, setActiveConversation] = useState<string>('');
  const [messages, setMessages] = useState<Message[]>([]);
  const [brandName, setBrandName] = useState('Your Bank');
  const [brandLogoUrl, setBrandLogoUrl] = useState('');
  const [brandPrimary, setBrandPrimary] = useState('#163b55');
  const [brandSecondary, setBrandSecondary] = useState('#287078');
  const [sidebarColor, setSidebarColor] = useState('auto');
  const [displayMode, setDisplayMode] = useState<'light'|'dark'>(() => localStorage.getItem('simulator-display-mode') === 'dark' ? 'dark' : 'light');
  const [language, setLanguage] = useState(() => localStorage.getItem('simulator-language') || 'en');
  const [newCustomerLogo, setNewCustomerLogo] = useState<File | null>(null);
  const [welcomeNotice, setWelcomeNotice] = useState({ title: 'Welcome', message: 'This is a fictional banking simulator. All accounts, balances, cards and transactions are for demonstration only. No real funds are held or moved, and no real payments are processed. Do not enter real banking passwords, card details or one-time codes.' });
  const [aboutNotice, setAboutNotice] = useState({ message: 'This customer portal is a demonstration environment and is not a licensed bank or deposit-taking institution. It does not hold deposits or process real payments. Bank identity and account presentation are configured by the administrator.' });
  const [privacyNotice, setPrivacyNotice] = useState({ message: 'This portal processes account profile details, sign-in information, account presentation, demonstration activity and customer-care messages to operate the service. Access is limited by account permissions. Do not submit real banking passwords, card security codes, government identity documents or other highly sensitive personal information.' });
  const [transferNotice, setTransferNotice] = useState({ title: 'Transfer information', message: 'Review the recipient and amount carefully before confirming.' });
  const [transferDisclosures, setTransferDisclosures] = useState({ preview_message: '', confirmation_message: '' });
  const [transferEnabled, setTransferEnabled] = useState(true);
  const [showWelcome, setShowWelcome] = useState(false);
  const [mobileNav, setMobileNav] = useState(false);
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState('');
  const [newCustomer, setNewCustomer] = useState({ display_name: '', email: '', username: '', phone: '', address: '', country_name: 'Nigeria', country_code: 'NG', currency_code: 'NGN', account_type: 'Everyday Account', bank_display_name: '', brand_primary_color: '#163b55', brand_secondary_color: '#287078', transfer_approved: false, admin_pin: '' });
  const [createdCredentials, setCreatedCredentials] = useState<{email:string;username:string;loginCode:string}|null>(null);
  const [editingCustomerId, setEditingCustomerId] = useState('');
  const [customerForm, setCustomerForm] = useState<any>({});
  const [adjust, setAdjust] = useState({ customer_id: '', amount: '', direction: 'in', description: 'Incoming account credit', sender_name: '', occurred_at: localDateTimeInput() });
  const [transfer, setTransfer] = useState({ transfer_type: 'domestic', recipient_name: '', recipient_bank: '', recipient_account: '', recipient_country: '', recipient_currency: '', swift_bic: '', amount: '', description: '', pin: '' });
  const [showTransferPreview, setShowTransferPreview] = useState(false);
  const [showTransferConfirm, setShowTransferConfirm] = useState(false);
  const [showPinPrompt, setShowPinPrompt] = useState(false);
  const [pin, setPin] = useState('');
  const [pinConfirm, setPinConfirm] = useState('');
  const [chatText, setChatText] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const entryRole = window.location.pathname.startsWith('/admin') ? 'admin' : 'customer';
  const t = (label: string) => {
    const dictionaries: Record<string, Record<string,string>> = {
      fr: {'Overview':'Vue d’ensemble','Customers':'Clients','Balance controls':'Gestion des soldes','Support inbox':'Boîte de support','Settings':'Paramètres','Activity':'Activité','Transfers':'Virements','Transactions':'Transactions','Notifications':'Notifications','Customer care':'Service client','Security':'Sécurité','Sign out':'Déconnexion','Workspace':'Espace de travail','Sign in to continue':'Connectez-vous pour continuer','Use the login details provided by your administrator.':'Utilisez les identifiants fournis par votre administrateur.','Email address':'Adresse e-mail','Password':'Mot de passe','Sign in':'Se connecter','Make a transfer':'Effectuer un virement','View activity':'Voir l’activité','Transfer money':'Envoyer de l’argent','Get support':'Contacter le support','Recent transactions':'Transactions récentes','View all':'Tout voir','Account settings':'Paramètres du compte','Personal information':'Informations personnelles','Account preferences':'Préférences du compte','Security and support':'Sécurité et assistance','Domestic transfer':'Virement national','International transfer':'Virement international','Transfer passcode':'Code secret du virement','Continue':'Continuer','Cancel':'Annuler'},
      es: {'Overview':'Resumen','Customers':'Clientes','Balance controls':'Control de saldos','Support inbox':'Bandeja de soporte','Settings':'Configuración','Activity':'Actividad','Transfers':'Transferencias','Transactions':'Transacciones','Notifications':'Notificaciones','Customer care':'Atención al cliente','Security':'Seguridad','Sign out':'Cerrar sesión','Workspace':'Espacio de trabajo','Sign in to continue':'Inicia sesión para continuar','Use the login details provided by your administrator.':'Usa los datos de acceso proporcionados por tu administrador.','Email address':'Correo electrónico','Password':'Contraseña','Sign in':'Iniciar sesión','Make a transfer':'Hacer una transferencia','View activity':'Ver actividad','Transfer money':'Transferir dinero','Get support':'Obtener ayuda','Recent transactions':'Transacciones recientes','View all':'Ver todo','Account settings':'Configuración de la cuenta','Personal information':'Información personal','Account preferences':'Preferencias de cuenta','Security and support':'Seguridad y soporte','Domestic transfer':'Transferencia nacional','International transfer':'Transferencia internacional','Transfer passcode':'Código de transferencia','Continue':'Continuar','Cancel':'Cancelar'},
      pt: {'Overview':'Visão geral','Customers':'Clientes','Balance controls':'Controlo de saldos','Support inbox':'Caixa de suporte','Settings':'Definições','Activity':'Atividade','Transfers':'Transferências','Transactions':'Transações','Notifications':'Notificações','Customer care':'Apoio ao cliente','Security':'Segurança','Sign out':'Terminar sessão','Workspace':'Área de trabalho','Sign in to continue':'Inicie sessão para continuar','Use the login details provided by your administrator.':'Use os dados fornecidos pelo administrador.','Email address':'Endereço de e-mail','Password':'Palavra-passe','Sign in':'Entrar','Make a transfer':'Fazer transferência','View activity':'Ver atividade','Transfer money':'Transferir dinheiro','Get support':'Obter apoio','Recent transactions':'Transações recentes','View all':'Ver tudo','Account settings':'Definições da conta','Personal information':'Informações pessoais','Account preferences':'Preferências da conta','Security and support':'Segurança e apoio','Domestic transfer':'Transferência nacional','International transfer':'Transferência internacional','Transfer passcode':'Código de transferência','Continue':'Continuar','Cancel':'Cancelar'},
      ar: {'Overview':'نظرة عامة','Customers':'العملاء','Balance controls':'إدارة الأرصدة','Support inbox':'صندوق الدعم','Settings':'الإعدادات','Activity':'النشاط','Transfers':'التحويلات','Transactions':'المعاملات','Notifications':'الإشعارات','Customer care':'خدمة العملاء','Security':'الأمان','Sign out':'تسجيل الخروج','Workspace':'مساحة العمل','Sign in to continue':'سجّل الدخول للمتابعة','Use the login details provided by your administrator.':'استخدم بيانات الدخول التي وفرها المسؤول.','Email address':'البريد الإلكتروني','Password':'كلمة المرور','Sign in':'تسجيل الدخول','Make a transfer':'إجراء تحويل','View activity':'عرض النشاط','Transfer money':'تحويل الأموال','Get support':'الحصول على الدعم','Recent transactions':'المعاملات الأخيرة','View all':'عرض الكل','Account settings':'إعدادات الحساب','Personal information':'المعلومات الشخصية','Account preferences':'تفضيلات الحساب','Security and support':'الأمان والدعم','Domestic transfer':'تحويل محلي','International transfer':'تحويل دولي','Transfer passcode':'رمز التحويل','Continue':'متابعة','Cancel':'إلغاء'},
      ko: {'Overview':'개요','Customers':'고객','Balance controls':'잔액 관리','Support inbox':'고객 지원함','Settings':'설정','Activity':'활동','Transfers':'이체','Transactions':'거래 내역','Notifications':'알림','Customer care':'고객 센터','Security':'보안','Sign out':'로그아웃','Workspace':'작업 공간','Sign in to continue':'계속하려면 로그인하세요','Use the login details provided by your administrator.':'관리자가 제공한 로그인 정보를 사용하세요.','Email address':'이메일 주소','Password':'비밀번호','Sign in':'로그인','Make a transfer':'이체하기','View activity':'활동 보기','Transfer money':'송금하기','Get support':'고객 지원 받기','Recent transactions':'최근 거래 내역','View all':'모두 보기','Account settings':'계정 설정','Personal information':'개인 정보','Account preferences':'계정 환경설정','Security and support':'보안 및 고객 지원','Domestic transfer':'국내 이체','International transfer':'해외 이체','Transfer passcode':'이체 비밀번호','Continue':'계속','Cancel':'취소'},
      de: {'Overview':'Übersicht','Customers':'Kunden','Settings':'Einstellungen','Transfers':'Überweisungen','Transactions':'Transaktionen','Notifications':'Benachrichtigungen','Security':'Sicherheit','Sign out':'Abmelden','Workspace':'Arbeitsbereich','Sign in':'Anmelden','Password':'Passwort','Recent transactions':'Letzte Transaktionen','View all':'Alle anzeigen','Account settings':'Kontoeinstellungen','Continue':'Weiter','Cancel':'Abbrechen'},
      it: {'Overview':'Panoramica','Customers':'Clienti','Settings':'Impostazioni','Transfers':'Bonifici','Transactions':'Transazioni','Notifications':'Notifiche','Security':'Sicurezza','Sign out':'Esci','Workspace':'Area di lavoro','Sign in':'Accedi','Password':'Password','Recent transactions':'Transazioni recenti','View all':'Vedi tutto','Account settings':'Impostazioni account','Continue':'Continua','Cancel':'Annulla'},
      nl: {'Overview':'Overzicht','Customers':'Klanten','Settings':'Instellingen','Transfers':'Overboekingen','Transactions':'Transacties','Notifications':'Meldingen','Security':'Beveiliging','Sign out':'Uitloggen','Workspace':'Werkruimte','Sign in':'Inloggen','Password':'Wachtwoord','Recent transactions':'Recente transacties','View all':'Alles bekijken','Account settings':'Accountinstellingen','Continue':'Doorgaan','Cancel':'Annuleren'},
      ja: {'Overview':'概要','Customers':'お客様','Settings':'設定','Transfers':'振込','Transactions':'取引履歴','Notifications':'通知','Security':'セキュリティ','Sign out':'ログアウト','Workspace':'ワークスペース','Sign in':'ログイン','Password':'パスワード','Recent transactions':'最近の取引','View all':'すべて表示','Account settings':'アカウント設定','Continue':'続行','Cancel':'キャンセル'},
      zh: {'Overview':'总览','Customers':'客户','Settings':'设置','Transfers':'转账','Transactions':'交易记录','Notifications':'通知','Security':'安全','Sign out':'退出登录','Workspace':'工作区','Sign in':'登录','Password':'密码','Recent transactions':'近期交易','View all':'查看全部','Account settings':'账户设置','Continue':'继续','Cancel':'取消'},
      hi: {'Overview':'अवलोकन','Customers':'ग्राहक','Settings':'सेटिंग्स','Transfers':'धन हस्तांतरण','Transactions':'लेनदेन','Notifications':'सूचनाएँ','Security':'सुरक्षा','Sign out':'लॉग आउट','Workspace':'कार्यस्थल','Sign in':'साइन इन','Password':'पासवर्ड','Recent transactions':'हाल के लेनदेन','View all':'सभी देखें','Account settings':'खाता सेटिंग्स','Continue':'जारी रखें','Cancel':'रद्द करें'},
      tr: {'Overview':'Genel Bakış','Customers':'Müşteriler','Settings':'Ayarlar','Transfers':'Transferler','Transactions':'İşlemler','Notifications':'Bildirimler','Security':'Güvenlik','Sign out':'Çıkış yap','Workspace':'Çalışma alanı','Sign in':'Giriş yap','Password':'Şifre','Recent transactions':'Son İşlemler','View all':'Tümünü gör','Account settings':'Hesap ayarları','Continue':'Devam et','Cancel':'İptal'},
      ru: {'Overview':'Обзор','Customers':'Клиенты','Settings':'Настройки','Transfers':'Переводы','Transactions':'Операции','Notifications':'Уведомления','Security':'Безопасность','Sign out':'Выйти','Workspace':'Рабочая область','Sign in':'Войти','Password':'Пароль','Recent transactions':'Последние операции','View all':'Показать все','Account settings':'Настройки аккаунта','Continue':'Продолжить','Cancel':'Отмена'},
      sw: {'Overview':'Muhtasari','Customers':'Wateja','Settings':'Mipangilio','Transfers':'Uhamisho','Transactions':'Miamala','Notifications':'Arifa','Security':'Usalama','Sign out':'Toka','Workspace':'Eneo la kazi','Sign in':'Ingia','Password':'Nenosiri','Recent transactions':'Miamala ya hivi karibuni','View all':'Tazama zote','Account settings':'Mipangilio ya akaunti','Continue':'Endelea','Cancel':'Ghairi'},
      yo: {'Overview':'Akopọ','Customers':'Àwọn oníbàárà','Settings':'Ètò','Transfers':'Gbigbe owó','Transactions':'Àwọn ìṣòwò','Notifications':'Àwọn ìfitónilétí','Security':'Ààbò','Sign out':'Jáde','Workspace':'Ibi iṣẹ́','Sign in':'Wọlé','Password':'Ọ̀rọ̀ aṣínà','Recent transactions':'Àwọn ìṣòwò tuntun','View all':'Wo gbogbo rẹ̀','Account settings':'Ètò àkáǹtì','Continue':'Tẹ̀síwájú','Cancel':'Fagilé'},
      ig: {'Overview':'Nchịkọta','Customers':'Ndị ahịa','Settings':'Ntọala','Transfers':'Nyefe ego','Transactions':'Azụmahịa','Notifications':'Ọkwa','Security':'Nchekwa','Sign out':'Pụọ','Workspace':'Ebe ọrụ','Sign in':'Banye','Password':'Okwuntughe','Recent transactions':'Azụmahịa ndị gara aga','View all':'Lee ha niile','Account settings':'Ntọala akaụntụ','Continue':'Gaa n’ihu','Cancel':'Kagbuo'},
      ur: {'Overview':'جائزہ','Customers':'صارفین','Settings':'ترتیبات','Transfers':'رقم کی منتقلی','Transactions':'لین دین','Notifications':'اطلاعات','Security':'سیکیورٹی','Sign out':'لاگ آؤٹ','Sign in':'سائن اِن','Password':'پاس ورڈ','Recent transactions':'حالیہ لین دین','View all':'سب دیکھیں','Account settings':'اکاؤنٹ کی ترتیبات','Continue':'جاری رکھیں','Cancel':'منسوخ'},
      ha: {'Overview':'Dubawa','Customers':'Abokan ciniki','Settings':'Saituna','Transfers':'Canja wurin kudi','Transactions':'Maamaloli','Notifications':'Sanarwa','Security':'Tsaro','Sign out':'Fita','Sign in':'Shiga','Password':'Kalmar sirri','Recent transactions':'Maamaloli na baya-bayan nan','View all':'Duba duka','Account settings':'Saitunan asusu','Continue':'Ci gaba','Cancel':'Soke'},
      bn: {'Overview':'সংক্ষিপ্ত বিবরণ','Customers':'গ্রাহক','Settings':'সেটিংস','Transfers':'ট্রান্সফার','Transactions':'লেনদেন','Notifications':'বিজ্ঞপ্তি','Security':'নিরাপত্তা','Sign out':'সাইন আউট','Sign in':'সাইন ইন','Password':'পাসওয়ার্ড','Recent transactions':'সাম্প্রতিক লেনদেন','View all':'সব দেখুন','Account settings':'অ্যাকাউন্ট সেটিংস','Continue':'চালিয়ে যান','Cancel':'বাতিল'},
      id: {'Overview':'Ringkasan','Customers':'Pelanggan','Settings':'Pengaturan','Transfers':'Transfer','Transactions':'Transaksi','Notifications':'Notifikasi','Security':'Keamanan','Sign out':'Keluar','Sign in':'Masuk','Password':'Kata sandi','Recent transactions':'Transaksi terbaru','View all':'Lihat semua','Account settings':'Pengaturan akun','Continue':'Lanjutkan','Cancel':'Batal'},
      vi: {'Overview':'Tổng quan','Customers':'Khách hàng','Settings':'Cài đặt','Transfers':'Chuyển tiền','Transactions':'Giao dịch','Notifications':'Thông báo','Security':'Bảo mật','Sign out':'Đăng xuất','Sign in':'Đăng nhập','Password':'Mật khẩu','Recent transactions':'Giao dịch gần đây','View all':'Xem tất cả','Account settings':'Cài đặt tài khoản','Continue':'Tiếp tục','Cancel':'Hủy'},
      th: {'Overview':'ภาพรวม','Customers':'ลูกค้า','Settings':'การตั้งค่า','Transfers':'การโอนเงิน','Transactions':'ธุรกรรม','Notifications':'การแจ้งเตือน','Security':'ความปลอดภัย','Sign out':'ออกจากระบบ','Sign in':'เข้าสู่ระบบ','Password':'รหัสผ่าน','Recent transactions':'ธุรกรรมล่าสุด','View all':'ดูทั้งหมด','Account settings':'การตั้งค่าบัญชี','Continue':'ดำเนินการต่อ','Cancel':'ยกเลิก'},
      pl: {'Overview':'Przegląd','Customers':'Klienci','Settings':'Ustawienia','Transfers':'Przelewy','Transactions':'Transakcje','Notifications':'Powiadomienia','Security':'Bezpieczeństwo','Sign out':'Wyloguj','Sign in':'Zaloguj się','Password':'Hasło','Recent transactions':'Ostatnie transakcje','View all':'Zobacz wszystkie','Account settings':'Ustawienia konta','Continue':'Kontynuuj','Cancel':'Anuluj'},
      uk: {'Overview':'Огляд','Customers':'Клієнти','Settings':'Налаштування','Transfers':'Перекази','Transactions':'Транзакції','Notifications':'Сповіщення','Security':'Безпека','Sign out':'Вийти','Sign in':'Увійти','Password':'Пароль','Recent transactions':'Останні транзакції','View all':'Переглянути всі','Account settings':'Налаштування облікового запису','Continue':'Продовжити','Cancel':'Скасувати'}
    };
    return dictionaries[language]?.[label] || label;
  };
  const customerBankName = profile?.role === 'customer' ? (account?.bank_display_name?.trim() || brandName || 'Your Bank') : brandName;
  const customerBankLogo = profile?.role === 'customer' ? (account?.bank_logo_url || '') : brandLogoUrl;
  const activeBrandPrimary = profile?.role === 'customer' && /^#[0-9A-Fa-f]{6}$/.test(account?.brand_primary_color || '') ? account!.brand_primary_color! : brandPrimary;
  const activeBrandSecondary = profile?.role === 'customer' && /^#[0-9A-Fa-f]{6}$/.test(account?.brand_secondary_color || '') ? account!.brand_secondary_color! : brandSecondary;
  const activeSidebarColor = sidebarColor === 'auto' ? activeBrandPrimary : sidebarColor;
  useEffect(() => { try { localStorage.setItem('simulator-language', language); } catch {} }, [language]);
  useEffect(() => { try { localStorage.setItem('simulator-display-mode', displayMode); } catch {} }, [displayMode]);

  const flash = (message: string) => { setToast(message); window.setTimeout(() => setToast(''), 3500); };
  const loadSettings = useCallback(async () => {
    if (!supabase) return;
    const { data } = await supabase.from('app_settings').select('key,value');
    for (const item of data || []) {
      if (item.key === 'brand_config') { setBrandName(item.value?.name || 'Your Bank'); setBrandLogoUrl(item.value?.logo_url || ''); setBrandPrimary(/^#[0-9A-Fa-f]{6}$/.test(item.value?.primary_color || '') ? item.value.primary_color : '#163b55'); setBrandSecondary(/^#[0-9A-Fa-f]{6}$/.test(item.value?.secondary_color || '') ? item.value.secondary_color : '#287078'); setSidebarColor(item.value?.sidebar_color === 'auto' || /^#[0-9A-Fa-f]{6}$/.test(item.value?.sidebar_color || '') ? item.value.sidebar_color : 'auto'); }
      if (item.key === 'welcome_notice') setWelcomeNotice(item.value || welcomeNotice);
      if (item.key === 'about_notice') setAboutNotice(item.value || aboutNotice);
      if (item.key === 'privacy_notice') setPrivacyNotice(item.value || privacyNotice);
      if (item.key === 'transfer_notice') setTransferNotice(item.value || transferNotice);
      if (item.key === 'transfer_disclosures') setTransferDisclosures({ preview_message: item.value?.preview_message || '', confirmation_message: item.value?.confirmation_message || '' });
      if (item.key === 'transfer_config') setTransferEnabled(item.value?.enabled !== false);
    }
  }, []);
  const addAvatarDisplayUrl = useCallback(async (person: Profile): Promise<Profile> => {
    if (!supabase || !person.avatar_url) return { ...person, avatar_display_url: null };
    const { data } = await supabase.storage.from('customer-profile-assets').createSignedUrl(person.avatar_url, 604800);
    return { ...person, avatar_display_url: data?.signedUrl || null };
  }, []);
  const loadCustomerData = useCallback(async (userId: string) => {
    if (!supabase) return;
    const { data: accountData, error: accountError } = await supabase
      .from('demo_accounts').select('*').eq('user_id', userId).maybeSingle();
    if (accountError) throw accountError;
    if (!accountData) {
      setAccount(null); setTransactions([]); setNotifications([]);
    } else {
      const [transactionResult, notificationResult] = await Promise.all([
        supabase.from('demo_transactions').select('*')
          .eq('account_id', accountData.id).eq('is_visible', true)
          .order('occurred_at', { ascending: false }).limit(30),
        supabase.from('notifications').select('*').eq('user_id', userId)
          .order('created_at', { ascending: false }).limit(30),
      ]);
      if (transactionResult.error) throw transactionResult.error;
      if (notificationResult.error) throw notificationResult.error;
      setAccount(accountData);
      setTransactions(transactionResult.data || []);
      // Notifications are intentionally independent of transaction visibility.
      // Hiding a history row must not delete or hide its existing notification.
      setNotifications(notificationResult.data || []);
    }
    const { data: ownConversations, error: conversationError } = await supabase.from('support_conversations').select('*').eq('customer_id', userId).order('last_message_at', { ascending: false });
    if (conversationError) throw conversationError;
    setConversations((ownConversations || []) as Conversation[]);
  }, []);
  const loadAdminData = useCallback(async () => {
    if (!supabase) return;
    const [p, a, c] = await Promise.all([
      supabase.from('profiles').select('id,role,display_name,email,username,avatar_url,phone,address,country_name,country_code,demo_pin_set_at,welcome_seen_at,created_at').eq('role','customer').order('created_at',{ascending:false}),
      supabase.from('demo_accounts').select('*'),
      supabase.from('support_conversations').select('*').order('last_message_at',{ascending:false}),
    ]);
    if (p.error) throw p.error; if (a.error) throw a.error; if (c.error) throw c.error;
    const accounts = a.data || [];
    const profilesWithAvatars = await Promise.all((p.data || []).map((person:any) => addAvatarDisplayUrl(person as Profile)));
    setCustomers(profilesWithAvatars.map((person:any) => ({ ...person, account: accounts.find((x:any) => x.user_id === person.id) })));
    const convos = c.data || [];
    const ids = [...new Set(convos.map((x:any) => x.customer_id))];
    const names = ids.length ? await supabase.from('profiles').select('id,display_name,email,role').in('id', ids) : { data: [] as any[] };
    setConversations(convos.map((x:any) => ({ ...x, customer: (names.data || []).find((n:any) => n.id === x.customer_id) })));
  }, [addAvatarDisplayUrl]);
  const loadMessages = useCallback(async (conversationId: string) => {
    if (!supabase || !conversationId) return;
    const { data, error: e } = await supabase.from('support_messages').select('*').eq('conversation_id', conversationId).order('created_at');
    if (e) throw e;
    const hydrated = await Promise.all((data || []).map(async (message:any) => {
      if (!message.attachment_path) return message;
      const { data: signed } = await supabase!.storage.from('support-attachments').createSignedUrl(message.attachment_path, 3600);
      return { ...message, attachment_url: signed?.signedUrl || null };
    }));
    setMessages(hydrated as Message[]);
  }, []);
  useEffect(() => {
    if (!supabase || profile?.role !== 'admin' || !adjust.customer_id) {
      setAdminTransactions([]); setAdminNotifications([]); return;
    }
    const accountId = customers.find(c => c.id === adjust.customer_id)?.account?.id;
    if (!accountId) { setAdminTransactions([]); setAdminNotifications([]); return; }
    let active = true;
    setAdminTransactionsLoading(true);
    Promise.all([
      supabase.from('demo_transactions').select('*').eq('account_id', accountId).order('occurred_at', { ascending: false }),
      supabase.from('notifications').select('id,title,body,read_at,created_at,transaction_id').eq('user_id', adjust.customer_id).order('created_at', { ascending: false }).limit(100),
    ]).then(([txResult, noticeResult]) => {
      if (!active) return;
      if (txResult.error) setError(txResult.error.message);
      if (noticeResult.error) setError(noticeResult.error.message);
      setAdminTransactions((txResult.data || []) as Tx[]);
      setAdminNotifications((noticeResult.data || []) as Notice[]);
      setAdminTransactionsLoading(false);
    }).catch((queryError:any) => { if (active) { setError(queryError.message || 'Unable to load customer history.'); setAdminTransactionsLoading(false); } });
    return () => { active = false; };
  }, [profile?.role, adjust.customer_id, customers]);

  const refresh = useCallback(async (current: Profile) => {
    await loadSettings();
    if (current.role === 'admin') await loadAdminData(); else await loadCustomerData(current.id);
  }, [loadSettings, loadAdminData, loadCustomerData]);

  useEffect(() => {
    if (!supabase) { setBooting(false); return; }
    let alive = true;
    supabase.auth.getSession().then(async ({ data }) => {
      if (!alive) return;
      const user = data.session?.user;
      setSessionUser(user || null);
      if (user) {
        const { data: p, error: e } = await supabase!.from('profiles').select('id,role,display_name,email,avatar_url,phone,address,country_name,country_code,demo_pin_set_at,welcome_seen_at,created_at').eq('id', user.id).maybeSingle();
        if (e) setError(e.message);
        else if (p && entryRole && p.role !== entryRole) { await supabase!.auth.signOut(); setSessionUser(null); setError(`This link is for ${entryRole === 'admin' ? 'administrators' : 'customers'} only. Sign in with the correct account.`); }
        else if (p) { const displayProfile = await addAvatarDisplayUrl(p as Profile); setProfile(displayProfile); await refresh(p as Profile); if (p.role === 'customer') setShowWelcome(true); }
      }
      setBooting(false);
    });
    const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => {
      setSessionUser(session?.user || null);
      if (!session) { setProfile(null); setAccount(null); setTransactions([]); setNotifications([]); }
    });
    return () => { alive = false; listener.subscription.unsubscribe(); };
  }, [refresh, addAvatarDisplayUrl]);
  useEffect(() => { document.title = 'Digital Banking customer portal'; }, []);
  useEffect(() => { localStorage.setItem('simulator-language', language); document.documentElement.lang = language; document.documentElement.dir = language === 'ar' ? 'rtl' : 'ltr'; }, [language]);
  useEffect(() => { if (!showWelcome) return; const previousOverflow = document.body.style.overflow; document.body.style.overflow = 'hidden'; return () => { document.body.style.overflow = previousOverflow; }; }, [showWelcome]);
  useEffect(() => {
    if (!profile || !supabase) return;
    const channel = supabase.channel('simulator-live-'+profile.id)
      .on('postgres_changes',{event:'*',schema:'public',table:'notifications',filter:'user_id=eq.'+profile.id},()=>loadCustomerData(profile.id))
      .on('postgres_changes',{event:'*',schema:'public',table:'demo_accounts',filter:'user_id=eq.'+profile.id},()=>profile.role==='customer' && loadCustomerData(profile.id))
      .on('postgres_changes',{event:'*',schema:'public',table:'profiles',filter:'id=eq.'+profile.id},async()=>{if(profile.role==='customer'){const {data}=await supabase!.from('profiles').select('id,role,display_name,email,avatar_url,phone,address,country_name,country_code,demo_pin_set_at,welcome_seen_at,created_at').eq('id',profile.id).maybeSingle();if(data)setProfile(await addAvatarDisplayUrl(data as Profile));}})
      .on('postgres_changes',{event:'*',schema:'public',table:'demo_transactions'},()=>profile.role==='customer' ? loadCustomerData(profile.id) : loadAdminData())
      .on('postgres_changes',{event:'*',schema:'public',table:'support_messages'},()=>activeConversation && loadMessages(activeConversation))
      
      .subscribe();
    return () => { supabase!.removeChannel(channel); };
  }, [profile, activeConversation, loadCustomerData, loadAdminData, loadMessages]);

  const login = async (e: FormEvent) => {
    e.preventDefault(); setError(''); setLoginBusy(true);
    try {
      if (!supabase) throw new Error('Supabase is not configured yet.');
      let signedInUser: any = null;
      if (entryRole === 'admin' || legacyLogin) {
        const { data, error: authError } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
        if (authError) throw authError;
        signedInUser = data.user;
      } else {
        const { data: loginData, error: loginError } = await supabase.functions.invoke('customer-login', {
          body: { username: loginUsername.trim(), code: loginCode }
        });
        if (loginError || !loginData?.token_hash) throw new Error(loginData?.error || 'The username or access code is incorrect.');
        const { data, error: verifyError } = await supabase.auth.verifyOtp({ token_hash: loginData.token_hash, type: 'magiclink' });
        if (verifyError || !data.user) throw new Error('Sign-in could not be completed. Check your details and try again.');
        signedInUser = data.user;
      }
      const { data: p, error: pErr } = await supabase.from('profiles').select('id,role,display_name,email,avatar_url,phone,address,country_name,country_code,demo_pin_set_at,welcome_seen_at,created_at').eq('id', signedInUser.id).single();
      if (pErr) throw pErr;
      if (entryRole && p.role !== entryRole) { await supabase.auth.signOut(); throw new Error(`This link is for ${entryRole === 'admin' ? 'administrators' : 'customers'} only. Sign in with the correct account.`); }
      const displayProfile = await addAvatarDisplayUrl(p as Profile); setProfile(displayProfile); await refresh(p as Profile); setTab('overview');
      if (p.role === 'customer') setShowWelcome(true);
    } catch (err:any) { setError(err.message || 'Unable to sign in'); }
    finally { setLoginBusy(false); }
  };
  const logout = async () => { await supabase?.auth.signOut(); setSessionUser(null); setProfile(null); setTab('overview'); };
  const act = async (body: Record<string, unknown>) => { setBusy(true); try { const result:any = await simulatorAction(body); return result; } finally { setBusy(false); } };
  const createCustomer = async (e: FormEvent) => {
    e.preventDefault(); setError('');
    try {
      if (!supabase) return;
      setBusy(true);
      // Refresh the administrator JWT immediately before the privileged Edge Function call.
      const { data: refreshed, error: refreshError } = await supabase.auth.refreshSession();
      if (refreshError || !refreshed.session) {
        throw new Error('Your administrator session has expired. Sign out and sign in again, then retry.');
      }
      const { data, error: invokeError } = await supabase.functions.invoke('create-customer', {
        body: { ...newCustomer, bank_display_name: newCustomer.bank_display_name.trim() || brandName.trim() || 'Your Bank' },
        headers: { Authorization: `Bearer ${refreshed.session.access_token}` },
      });
      if (invokeError) {
        let detail = invokeError.message || 'Customer creation failed.';
        const context = (invokeError as any).context;
        if (context && typeof context.json === 'function') {
          try {
            const payload = await context.json();
            if (payload?.error) detail = payload.error;
          } catch { /* retain the SDK error message */ }
        }
        throw new Error(detail);
      }
      if (data?.error) throw new Error(data.error);
      if (newCustomerLogo && supabase) {
        try {
          const ext = newCustomerLogo.type === 'image/png' ? 'png' : newCustomerLogo.type === 'image/webp' ? 'webp' : 'jpg';
          const path = `customers/${data.customer.id}/bank-logo-${Date.now()}.${ext}`;
          const { error: uploadError } = await supabase.storage.from('brand-assets').upload(path,newCustomerLogo,{contentType:newCustomerLogo.type,upsert:false,cacheControl:'3600'});
          if (uploadError) throw uploadError;
          const { data: publicLogo } = supabase.storage.from('brand-assets').getPublicUrl(path);
          const { error: logoSaveError } = await supabase.from('demo_accounts').update({bank_logo_url:publicLogo.publicUrl}).eq('user_id',data.customer.id);
          if (logoSaveError) throw logoSaveError;
        } catch (logoError:any) { setError('Customer created successfully, but the logo could not be saved: '+logoError.message); }
      }
      setCreatedCredentials({ email: data.customer.email, username: data.customer.username, loginCode: data.login_code });
      setNewCustomerLogo(null);
      setNewCustomer({ display_name: '', email: '', username: '', phone: '', address: '', country_name: 'Nigeria', country_code: 'NG', currency_code: 'NGN', account_type: 'Everyday Account', bank_display_name: '', brand_primary_color: '#163b55', brand_secondary_color: '#287078', transfer_approved: false, admin_pin: '' }); await loadAdminData(); flash('Customer account created. Copy and share the five-digit login code.');
    } catch (err:any) { setError(err.message); }
    finally { setBusy(false); }
  };

  const startEditCustomer = (customer: Profile & { account?: Account }) => {
    const a = customer.account;
    setEditingCustomerId(customer.id);
    setCustomerForm({
      display_name: customer.display_name || '', email: customer.email || '', username: customer.username || '',
      phone: customer.phone || '', address: customer.address || '',
      country_name: a?.country_name || customer.country_name || 'Nigeria',
      country_code: a?.country_code || customer.country_code || 'NG',
      currency_code: a?.currency_code || 'NGN',
      avatar_url: customer.avatar_url || '', avatar_preview_url: customer.avatar_display_url || '',
      display_account_name: a?.display_account_name || 'Everyday account',
      bank_display_name: a?.bank_display_name || 'Your Bank',
      brand_primary_color: a?.brand_primary_color || '#163b55', brand_secondary_color: a?.brand_secondary_color || '#287078',
      bank_logo_url: a?.bank_logo_url || '', bank_banner_url: a?.bank_banner_url || '',
      account_number: a?.account_number || String(a?.account_suffix || '').padStart(10, '0'),
      account_type: a?.account_type || 'Everyday Account',
      account_status: a?.account_status || 'Active',
      branch_name: a?.branch_name || '', branch_address: a?.branch_address || '', support_phone: a?.support_phone || '', support_email: a?.support_email || '', website_url: a?.website_url || '',
      cardholder_name: a?.cardholder_name || customer.display_name || '',
      card_last4: a?.card_last4 || '', card_expiry: a?.card_expiry || '',
      card_status: a?.card_status || 'Inactive', card_image_url: a?.card_image_url || '',
      transfer_approved: Boolean(a?.transfer_approved), admin_pin: '',
    });
    setError('');
  };
  const uploadCustomerImage = async (field: 'avatar_url'|'bank_logo_url'|'bank_banner_url'|'card_image_url', file?: File) => {
    if (!supabase || !editingCustomerId || !file) return;
    if (!['image/png','image/jpeg','image/webp'].includes(file.type) || file.size > 5 * 1024 * 1024) {
      setError('Choose a PNG, JPG or WebP image smaller than 5 MB.');
      return;
    }
    try {
      setBusy(true);
      const ext = file.type === 'image/png' ? 'png' : file.type === 'image/webp' ? 'webp' : 'jpg';
      const path = 'customers/' + editingCustomerId + '/' + field + '-' + Date.now() + '.' + ext;
      const bucket = field === 'avatar_url' ? 'customer-profile-assets' : 'brand-assets';
      const { error: uploadError } = await supabase.storage.from(bucket).upload(path, file, { contentType: file.type, upsert: false, cacheControl: '3600' });
      if (uploadError) throw uploadError;
      if (field === 'avatar_url') {
        const { data } = await supabase.storage.from(bucket).createSignedUrl(path, 604800);
        setCustomerForm((old: any) => ({ ...old, avatar_url: path, avatar_preview_url: data?.signedUrl || '' }));
      } else {
        const { data } = supabase.storage.from(bucket).getPublicUrl(path);
        setCustomerForm((old: any) => ({ ...old, [field]: data.publicUrl }));
      }
      flash('Image uploaded. Save the customer profile to publish the change.');
    } catch (err: any) { setError(err.message || 'Image upload failed.'); }
    finally { setBusy(false); }
  };
  const saveCustomerProfile = async (e: FormEvent) => {
    e.preventDefault(); setError('');
    if (!supabase || !editingCustomerId) return;
    const countryCode = String(customerForm.country_code || '').trim().toUpperCase();
    const currencyCode = String(customerForm.currency_code || '').trim().toUpperCase();
    const username = String(customerForm.username || '').trim().toLowerCase();
    if (!/^[a-z0-9][a-z0-9._-]{2,39}$/.test(username)) { setError('Username must be 3–40 characters and use letters, numbers, dots, underscores or hyphens.'); return; }
    const cardLast4 = String(customerForm.card_last4 || '').replace(/\D/g, '');
    if (!/^[A-Z]{2}$/.test(countryCode)) { setError('Country code must contain two letters, for example NG or GB.'); return; }
    if (!/^[A-Z]{3}$/.test(currencyCode)) { setError('Currency must be a three-letter ISO code, for example NGN, USD or GBP.'); return; }
    if (cardLast4 && !/^\d{4}$/.test(cardLast4)) { setError('Enter exactly four display digits. Never enter a full card number.'); return; }
    try {
      setBusy(true);
      const { error: profileError } = await supabase.from('profiles').update({
        display_name: customerForm.display_name.trim(), username, phone: customerForm.phone.trim() || null,
        address: customerForm.address.trim() || null, country_name: customerForm.country_name.trim() || null,
        country_code: countryCode, avatar_url: customerForm.avatar_url || null,
      }).eq('id', editingCustomerId);
      if (profileError) throw profileError;
      const { error: accountError } = await supabase.from('demo_accounts').update({
        display_account_name: customerForm.display_account_name.trim(),
        bank_display_name: customerForm.bank_display_name.trim() || 'Your Bank',
        brand_primary_color: /^#[0-9A-Fa-f]{6}$/.test(customerForm.brand_primary_color) ? customerForm.brand_primary_color : '#163b55',
        brand_secondary_color: /^#[0-9A-Fa-f]{6}$/.test(customerForm.brand_secondary_color) ? customerForm.brand_secondary_color : '#287078',
        bank_logo_url: customerForm.bank_logo_url || null, bank_banner_url: customerForm.bank_banner_url || null,
        country_name: customerForm.country_name.trim(), country_code: countryCode, currency_code: currencyCode,
        account_number: String(customerForm.account_number || '').replace(/\D/g, '') || null,
        account_suffix: String(customerForm.account_number || '').replace(/\D/g, '').slice(-4) || '0000',
        account_type: customerForm.account_type.trim(), account_status: customerForm.account_status,
        transfer_approved: Boolean(customerForm.transfer_approved), support_phone: customerForm.support_phone.trim() || null, support_email: customerForm.support_email.trim() || null, website_url: customerForm.website_url.trim() || null,
        cardholder_name: customerForm.cardholder_name.trim() || customerForm.display_name.trim(),
        card_last4: cardLast4 || null, card_expiry: customerForm.card_expiry.trim() || null,
        card_status: customerForm.card_status, card_image_url: customerForm.card_image_url || null,
      }).eq('user_id', editingCustomerId);
      if (accountError) throw accountError;
      const { error: logError } = await supabase.from('activity_logs').insert({
        admin_id: profile?.id, action: 'customer_profile_updated', target_user_id: editingCustomerId,
        details: { country_code: countryCode, currency_code: currencyCode, simulator_only: true },
      });
      if (logError) console.warn('Profile saved but activity log failed:', logError.message);
      await loadAdminData();
      setEditingCustomerId('');
      flash('Customer profile and account presentation saved.');
    } catch (err: any) { setError(err.message || 'Unable to save customer profile.'); }
    finally { setBusy(false); }
  };

  const adjustBalance = async (e: FormEvent) => {
    e.preventDefault(); setError('');
    try {
      await act({ action:'admin_record_transaction', customer_id:adjust.customer_id, amount:Number(adjust.amount), direction:adjust.direction, description:adjust.description, sender_name:adjust.sender_name.trim(), occurred_at:new Date(adjust.occurred_at).toISOString() });
      setAdjust({ ...adjust, amount:'', sender_name:'', occurred_at:localDateTimeInput() });
      await loadAdminData(); flash('Account transaction recorded and balance updated.');
    } catch (err:any) { setError(err.message); }
  };
  const setTransactionCustomerVisibility = async (transaction: Tx) => {
    if (!supabase || !profile || !selectedCustomer?.account) return;
    const makeVisible = transaction.is_visible === false;
    try {
      setBusy(true);
      const { error: updateError } = await supabase.from('demo_transactions').update({
        is_visible: makeVisible,
        hidden_at: makeVisible ? null : new Date().toISOString(),
        hidden_by: makeVisible ? null : profile.id,
      }).eq('id', transaction.id);
      if (updateError) throw updateError;
      setAdminTransactions(rows => rows.map(row => row.id === transaction.id ? {
        ...row, is_visible: makeVisible, hidden_at: makeVisible ? null : new Date().toISOString(), hidden_by: makeVisible ? null : profile.id,
      } : row));
      flash(makeVisible ? 'Transaction restored to the customer history. Balance unchanged.' : 'Transaction hidden from customer history. Balance unchanged.');
    } catch (err: any) { setError(err.message || 'Transaction visibility could not be changed.'); }
    finally { setBusy(false); }
  };
  const deleteCustomerTransaction = async (transaction: Tx) => {
    if (!selectedCustomer || !window.confirm('Permanently delete this transaction and its linked customer notification? The customer balance will remain unchanged.')) return;
    setError('');
    try {
      await act({ action: 'admin_delete_transaction', transaction_id: transaction.id });
      setAdminTransactions(rows => rows.filter(row => row.id !== transaction.id));
      setAdminNotifications(rows => rows.filter(row => row.transaction_id !== transaction.id));
      flash('Transaction and linked notification deleted. Customer balance unchanged.');
    } catch (err:any) { setError(err.message || 'Transaction could not be deleted.'); }
  };
  const deleteCustomerNotification = async (notice: Notice) => {
    if (!window.confirm('Delete this customer notification? This does not change the customer balance or transaction history.')) return;
    setError('');
    try {
      await act({ action: 'admin_delete_notification', notification_id: notice.id });
      setAdminNotifications(rows => rows.filter(row => row.id !== notice.id));
      flash('Customer notification deleted. Balance and transaction history unchanged.');
    } catch (err:any) { setError(err.message || 'Notification could not be deleted.'); }
  };
  const changePassword = async (e: FormEvent) => {
    e.preventDefault(); setError('');
    if (newPassword.length < 10) { setError('Use at least 10 characters for your password.'); return; }
    if (newPassword !== confirmPassword) { setError('The password entries do not match.'); return; }
    try { const { error: updateError } = await supabase!.auth.updateUser({ password: newPassword }); if (updateError) throw updateError; setNewPassword(''); setConfirmPassword(''); flash('Password updated.'); }
    catch (err:any) { setError(err.message); }
  };
  const issueCustomerLoginCode = async () => {
    setError('');
    if (!editingCustomerId) return;
    const username = String(customerForm.username || '').trim().toLowerCase();
    if (!/^[a-z0-9][a-z0-9._-]{2,39}$/.test(username)) { setError('Enter a username between 3 and 40 characters using letters, numbers, dots, underscores or hyphens.'); return; }
    try {
      setBusy(true);
      const { data: refreshed, error: refreshError } = await supabase!.auth.refreshSession();
      if (refreshError || !refreshed.session) throw new Error('Your administrator session has expired. Sign in again.');
      const { data, error: invokeError } = await supabase!.functions.invoke('set-customer-login', {
        body: { user_id: editingCustomerId, username },
        headers: { Authorization: `Bearer ${refreshed.session.access_token}` },
      });
      if (invokeError || !data?.login_code) throw new Error(data?.error || invokeError?.message || 'Could not issue a customer login code.');
      setCustomerForm((old:any)=>({...old,username:data.username}));
      setCreatedCredentials({ email: data.email, username: data.username, loginCode: data.login_code });
      flash('New customer login details are ready. Copy them from the secure message.');
    } catch (err:any) { setError(err.message); }
    finally { setBusy(false); }
  };
  const issueAdminPin = async () => {
    setError('');
    if (!editingCustomerId) return;
    if (!/^\d{4,6}$/.test(String(customerForm.admin_pin || ''))) { setError('Enter a 4–6 digit PIN to issue to this customer.'); return; }
    try {
      setBusy(true);
      await act({ action:'admin_set_pin', customer_id:editingCustomerId, pin:String(customerForm.admin_pin) });
      setCustomerForm((old:any)=>({...old,admin_pin:''}));
      await loadAdminData();
      flash('Administrator-issued simulator PIN saved. Share it securely with the customer.');
    } catch(err:any) { setError(err.message); }
    finally { setBusy(false); }
  };
  const makeTransfer = async (e: FormEvent) => {
    e.preventDefault(); setError('');
    const accountIdentifier = transfer.recipient_account.replace(/\s/g,'').toUpperCase();
    const validIdentifier = transfer.transfer_type === 'international' ? /^[A-Z0-9]{8,34}$/.test(accountIdentifier) : /^\d{8,20}$/.test(accountIdentifier);
    if (!transfer.recipient_name.trim() || !transfer.recipient_bank.trim() || !validIdentifier) { setError(transfer.transfer_type === 'international' ? 'Enter the beneficiary name, bank and a valid IBAN or international account identifier.' : 'Enter the recipient name, bank and a valid account number.'); return; }
    if (transfer.transfer_type === 'international' && (!/^[A-Z]{2}$/.test(transfer.recipient_country.trim().toUpperCase()) || !/^[A-Z]{3}$/.test(transfer.recipient_currency.trim().toUpperCase()) || !/^[A-Z]{4}[A-Z]{2}[A-Z0-9]{2}([A-Z0-9]{3})?$/.test(transfer.swift_bic.trim().toUpperCase()) || (/^[A-Z]{2}\d{2}/.test(accountIdentifier) && !isValidIban(accountIdentifier)))) { setError('Check the destination country, ISO currency, SWIFT/BIC format and IBAN checksum.'); return; }
    if (!Number.isFinite(Number(transfer.amount)) || Number(transfer.amount) <= 0 || !transfer.description.trim()) { setError('Enter a valid amount and transfer description.'); return; }
    if (!account?.transfer_approved) { setError('Your administrator has not approved transfers for this account yet.'); return; }
    if (!profile?.demo_pin_set_at) { setError('An administrator must issue your Transfer PIN before you can continue.'); return; }
    setTransfer(old => ({ ...old, pin: '' })); setShowTransferPreview(true);
  };
  const continueFromTransferPreview = () => { setShowTransferPreview(false); setShowPinPrompt(true); };
  const verifyTransferPin = async () => {
    setError('');
    if (!/^\d{4,6}$/.test(transfer.pin)) { setError('Enter the 4–6 digit passcode issued by your administrator.'); return; }
    try { const result:any = await act({ action:'verify_transfer_pin', pin:transfer.pin }); if (!result?.valid) { setError('Wrong passcode. Please check it and try again.'); return; } if (result.notice) setTransferNotice(result.notice); setShowPinPrompt(false); setShowTransferConfirm(true); }
    catch(err:any) { setError(err.message || 'Passcode verification failed.'); }
  };
  const confirmTransfer = async () => {
    setError('');
    if (!account?.transfer_approved || !profile?.demo_pin_set_at) { setError('Transfer access is not enabled for this account.'); return; }
    try {
      const maskedIdentifier = '••••' + transfer.recipient_account.replace(/\s/g,'').slice(-4);
      const description = (transfer.transfer_type.toUpperCase() + ' ' + transfer.recipient_name.trim() + ' ' + transfer.recipient_bank.trim() + ' ' + (transfer.recipient_country || 'DOM') + ' ' + (transfer.recipient_currency || account?.currency_code || '') + ' ' + (transfer.swift_bic || '') + ' ' + maskedIdentifier + ' ' + transfer.description.trim()).slice(0,160);
      await act({ action:'simulate_transfer', amount:Number(transfer.amount), description, pin:transfer.pin });
      setTransfer({transfer_type:'domestic',recipient_name:'',recipient_bank:'',recipient_account:'',recipient_country:'',recipient_currency:'',swift_bic:'',amount:'',description:'',pin:''}); setShowTransferConfirm(false); setShowPinPrompt(false);
      if(profile) await loadCustomerData(profile.id); flash('Your account activity has been updated. No payment was sent.');
    } catch(err:any) { setError(err.message); }
  };
    const startChat = async () => {
    if (!supabase || !profile) return;

    try {
      let existing: Conversation | undefined = conversations.find(
        c =>
          c.customer_id === profile.id &&
          ['open', 'pending'].includes(c.status)
      );

      if (!existing) {
        const { data, error: e } = await supabase
          .from('support_conversations')
          .insert({
            customer_id: profile.id,
            status: 'open'
          })
          .select()
          .single();

        if (e) throw e;
        existing = data as Conversation;
      }

      if (!existing) {
        throw new Error('Unable to open support conversation.');
      }

      setActiveConversation(existing.id);
      await loadMessages(existing.id);
      setTab('support');
    } catch (err: any) {
      setError(err.message);
    }
  };
  const sendMessage = async (e:FormEvent) => {
    e.preventDefault(); if(!supabase || !profile || !activeConversation || !chatText.trim())return;
    try {
      const convo = conversations.find(c=>c.id===activeConversation);
      const customerId = profile.role==='customer' ? profile.id : convo?.customer_id;
      if(!customerId) throw new Error('Choose a support conversation first.');
      const {error:e2}=await supabase.from('support_messages').insert({conversation_id:activeConversation,customer_id:customerId,sender_id:profile.id,body:chatText.trim()});
      if(e2)throw e2; setChatText(''); await loadMessages(activeConversation);
    }catch(err:any){setError(err.message);}
  };
  const sendChatImage = async (file?: File) => {
    if (!supabase || !profile || !activeConversation || !file) return;
    if (!['image/jpeg','image/png','image/webp','image/gif'].includes(file.type) || file.size < 1 || file.size > 5 * 1024 * 1024) {
      setError('Choose a JPG, PNG, WebP or GIF image up to 5 MB.'); return;
    }
    const convo = conversations.find(c=>c.id===activeConversation);
    const customerId = profile.role==='customer' ? profile.id : convo?.customer_id;
    if (!customerId) { setError('Choose a support conversation first.'); return; }
    try {
      setBusy(true);
      const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g,'_').slice(-100) || 'image';
      const path = customerId + '/' + activeConversation + '/' + Date.now() + '-' + safeName;
      const { error: uploadError } = await supabase.storage.from('support-attachments').upload(path,file,{contentType:file.type,upsert:false,cacheControl:'3600'});
      if (uploadError) throw uploadError;
      const { error: messageError } = await supabase.from('support_messages').insert({
        conversation_id:activeConversation,customer_id:customerId,sender_id:profile.id,body:'Image attachment',
        attachment_path:path,attachment_mime_type:file.type,attachment_name:safeName,attachment_size_bytes:file.size
      });
      if (messageError) { await supabase.storage.from('support-attachments').remove([path]); throw messageError; }
      await loadMessages(activeConversation); flash('Image sent to customer support.');
    } catch(err:any) { setError(err.message || 'Image could not be sent.'); }
    finally { setBusy(false); }
  };
  const deleteConversation = async () => {
    if (!supabase || !activeConversation || !profile) return;
    if (!window.confirm('Delete this support conversation and its messages? This cannot be undone.')) return;
    try {
      setBusy(true);
      const { data: attachments, error: listError } = await supabase.from('support_messages').select('attachment_path').eq('conversation_id',activeConversation).not('attachment_path','is',null);
      if (listError) throw listError;
      const paths = (attachments || []).map((x:any)=>x.attachment_path).filter(Boolean);
      if (paths.length) { const { error: removeError } = await supabase.storage.from('support-attachments').remove(paths); if (removeError) throw removeError; }
      const { error: deleteError } = await supabase.from('support_conversations').delete().eq('id',activeConversation);
      if (deleteError) throw deleteError;
      setMessages([]); setActiveConversation('');
      if (profile.role==='admin') await loadAdminData(); else await loadCustomerData(profile.id);
      flash('Conversation deleted.');
    } catch(err:any) { setError(err.message || 'Conversation could not be deleted.'); }
    finally { setBusy(false); }
  };
  const uploadBankBrandLogo = async (file?: File) => {
    if (!supabase || !file) return;
    if (!['image/png','image/jpeg','image/webp','image/svg+xml'].includes(file.type) || file.size > 5 * 1024 * 1024) { setError('Choose a PNG, JPG, WebP or SVG logo smaller than 5 MB.'); return; }
    try {
      setBusy(true);
      const ext = file.type === 'image/svg+xml' ? 'svg' : file.type === 'image/png' ? 'png' : file.type === 'image/webp' ? 'webp' : 'jpg';
      const path = 'bank-brand/logo-' + Date.now() + '.' + ext;
      const { error: uploadError } = await supabase.storage.from('brand-assets').upload(path, file, { contentType: file.type, upsert: false, cacheControl: '3600' });
      if (uploadError) throw uploadError;
      const { data } = supabase.storage.from('brand-assets').getPublicUrl(path);
      setBrandLogoUrl(data.publicUrl);
      flash('Logo uploaded. Save bank identity to publish it.');
    } catch (err:any) { setError(err.message || 'Logo upload failed.'); }
    finally { setBusy(false); }
  };
  const saveNotice = async (key:string,value:unknown) => {
    if(!supabase)return;
    try { const {error:e}=await supabase.from('app_settings').upsert({key,value,updated_at:new Date().toISOString()},{onConflict:'key'}); if(e)throw e; flash('Settings saved.'); }
    catch(err:any){setError(err.message);}
  };
  const unread = notifications.filter(n=>!n.read_at).length;
  const nav = profile?.role==='admin'
    ? [{id:'overview',label:'Overview',icon:LayoutDashboard},{id:'customers',label:'Customers',icon:Users},{id:'balances',label:'Balance controls',icon:Wallet},{id:'transactions',label:'Transactions',icon:Activity},{id:'support',label:'Support inbox',icon:MessageCircle},{id:'settings',label:'Brand & content',icon:Settings},{id:'security',label:'Security',icon:ShieldCheck},{id:'activity',label:'Activity log',icon:Activity}]
    : [{id:'overview',label:'Overview',icon:LayoutDashboard},{id:'transfer',label:'Transfers',icon:ArrowLeftRight},{id:'transactions',label:'Transactions',icon:Activity},{id:'notifications',label:'Notifications',icon:Bell},{id:'support',label:'Customer care',icon:MessageCircle},{id:'security',label:'Security',icon:ShieldCheck},{id:'about',label:'About us',icon:Info},{id:'settings',label:'Settings',icon:Settings}];
  const selectedCustomer = customers.find(c=>c.id===adjust.customer_id);
  useEffect(() => {
    if (brandName.trim() && !newCustomer.bank_display_name.trim()) setNewCustomer(old => ({ ...old, bank_display_name: brandName.trim() }));
  }, [brandName]);
  const totalSimulated = useMemo(()=>customers.reduce((sum,c)=>sum+Number(c.account?.simulated_balance||0),0),[customers]);

  if (booting) return <div className="center-screen"><div className="spinner"/><p>Loading your account…</p></div>;
  if (!isSupabaseConfigured) return <div className="center-screen"><div className="login-card"><Brand name={brandName} logoUrl={brandLogoUrl}/><h1>Connection setup needed</h1><p>The application files are ready, but the Supabase connection details must be present as Vercel environment variables.</p><p className="muted">Required: <code>VITE_SUPABASE_URL</code> and <code>VITE_SUPABASE_ANON_KEY</code>. Use the existing project URL and public publishable/anon key only. Never use a service-role key in this browser app.</p><SimulatorDisclosure/></div></div>;
  if ((!sessionUser || !profile) && entryRole === null) return <main style={{minHeight:'100vh',background:'#f4f7fb',color:'#17243b',fontFamily:'system-ui,sans-serif',display:'grid',placeItems:'center',padding:'28px'}}>
    <section style={{width:'min(100%,760px)',background:'#fff',border:'1px solid #dfe6ef',borderRadius:20,padding:'clamp(24px,5vw,48px)',boxShadow:'0 18px 55px rgba(20,40,70,.08)'}}>
      <p style={{fontSize:12,fontWeight:800,letterSpacing:2,color:'#526b87'}}>FICTIONAL PRODUCT DEMONSTRATION</p>
      <h1 style={{fontSize:'clamp(30px,5vw,46px)',lineHeight:1.1,margin:'14px 0'}}>A finance interface simulator.</h1>
      <p style={{fontSize:17,lineHeight:1.7,color:'#52617a',maxWidth:650}}>This website is a software demonstration for exploring fictional account screens, sample transactions and customer-support workflows. It is not a bank or financial institution.</p>
      <div style={{background:'#fff8e8',border:'1px solid #f0d9a8',borderRadius:12,padding:16,lineHeight:1.6,margin:'24px 0'}}>
        <strong>Important:</strong> No real deposits, withdrawals, transfers or payments are possible. Do not enter real banking passwords, card details, security codes or one-time passcodes. Use only test credentials issued for this demonstration.
      </div>
      <div style={{display:'flex',gap:12,flexWrap:'wrap',marginTop:24}}>
        <a href="/user" style={{display:'inline-block',background:'#183b5b',color:'#fff',padding:'13px 20px',borderRadius:10,textDecoration:'none',fontWeight:700}}>Customer demo sign-in</a>
        <a href="/admin" style={{display:'inline-block',background:'#edf2f7',color:'#183b5b',padding:'13px 20px',borderRadius:10,textDecoration:'none',fontWeight:700}}>Administrator sign-in</a>
      </div>
      <p style={{fontSize:12,lineHeight:1.6,color:'#718096',marginTop:28}}>This demonstration is independently developed and is not affiliated with, endorsed by, or connected to any real bank, payment provider or financial institution.</p>
    </section>
  </main>;
  if (!sessionUser || !profile) return <main className="customer-auth">
    <section className="customer-login-card">
      <div className="customer-login-heading">
        <span>ACCOUNT ACCESS</span>
        <h1>Welcome back</h1>
        <p>Sign in with the access details provided by your administrator.</p>
      </div>
      <form className="customer-login-form" onSubmit={login}>
        {error&&<div role="alert" className="customer-login-error">{error}</div>}
        {(entryRole === 'admin' || legacyLogin) ? <>
          <label>Email address
            <input className="customer-login-input" type="email" value={email} onChange={e=>setEmail(e.target.value)} placeholder="Enter your email address" autoComplete="username" required/>
          </label>
          <label>Password
            <input className="customer-login-input" type="password" value={password} onChange={e=>setPassword(e.target.value)} placeholder="Enter your password" autoComplete="current-password" required/>
          </label>
        </> : <>
          <label>Username
            <input className="customer-login-input" type="text" value={loginUsername} onChange={e=>setLoginUsername(e.target.value.toLowerCase().replace(/[^a-z0-9._-]/g,''))} placeholder="Enter your username" autoComplete="username" minLength={3} maxLength={40} required/>
          </label>
          <label>Five-digit access code
            <input className="customer-login-input" type="password" inputMode="numeric" pattern="[0-9]{5}" maxLength={5} value={loginCode} onChange={e=>setLoginCode(e.target.value.replace(/\D/g,'').slice(0,5))} placeholder="Enter your 5-digit code" autoComplete="off" required/>
          </label>
        </>}
        <button className="customer-login-submit" type="submit" disabled={loginBusy}>{loginBusy?'Please wait…':'Continue'}</button>
        {entryRole === 'customer' && <button type="button" className="customer-login-legacy" onClick={()=>{setLegacyLogin(!legacyLogin);setError('');}}>{legacyLogin?'Use username and five-digit code':'Existing customer? Sign in with email and password'}</button>}
      </form>
      <div className="customer-login-disclosure"><ShieldCheck size={16}/><p><strong>Security notice:</strong> Never enter your real banking credentials on an unverified website, and never share your passwords, PINs, card details or one-time codes with anyone. Use only the access details issued for this portal.</p></div>
    </section>
  </main>;

  return <div style={{'--brand-primary': activeBrandPrimary, '--brand-secondary': activeBrandSecondary, '--sidebar-color': activeSidebarColor} as CSSProperties} className={"app-shell " + (profile.role === "customer" ? "customer-app" : "admin-app") + (displayMode === 'dark' ? " theme-dark" : "")}><aside className={`sidebar ${mobileNav?'open':''}`}><div className="side-brand"><Brand name={customerBankName} logoUrl={customerBankLogo} showTagline={profile.role==='admin'}/><button className="icon-btn mobile-close" onClick={()=>setMobileNav(false)}><X/></button></div><div className="profile-mini">{profile.avatar_display_url?<img className="profile-avatar-image" src={profile.avatar_display_url} alt=""/>:<div className="avatar">{profile.display_name?.slice(0,1).toUpperCase()||'U'}</div>}<div><strong>{profile.display_name}</strong><small>{profile.role==='admin'?'Administrator':'Customer account'}</small></div></div><div className="nav-label">{t('Workspace').toUpperCase()}</div><nav>{nav.map(item=>{const Icon=item.icon;return <button key={item.id} className={`nav-item ${tab===item.id?'active':''}`} onClick={()=>{setTab(item.id);setMobileNav(false);setError('');}}><Icon size={18}/>{t(item.label)}{item.id==='notifications'&&unread>0&&<span className="nav-count">{unread}</span>}</button>;})}</nav><div className="sidebar-bottom">{profile.role==='admin'&&<div className="side-disclosure"><ShieldCheck size={17}/><span>Simulator environment<br/><b>No real money movement</b></span></div>}<button className="nav-item" onClick={logout}><LogOut size={18}/> Sign out</button></div></aside><main className="main-area"><header className="topbar"><button className="icon-btn menu-toggle" onClick={()=>setMobileNav(true)}><Menu/></button><div><div className="breadcrumb">{t('Workspace')} <span>/</span> {t(nav.find(n=>n.id===tab)?.label||'Overview')}</div><h1>{t(nav.find(n=>n.id===tab)?.label||'Overview')}</h1></div><div className="top-actions"><button type="button" className="icon-btn theme-toggle" onClick={()=>setDisplayMode(mode=>mode==='light'?'dark':'light')} aria-label={displayMode==='light'?'Switch to dark mode':'Switch to light mode'} title={displayMode==='light'?'Dark mode':'Light mode'}>{displayMode==='light'?<Moon size={18}/>:<Sun size={18}/>}</button><label className="language-picker" aria-label="Interface language"><span>Language</span><select value={language} onChange={e=>setLanguage(e.target.value)}><option value="en">English</option><option value="fr">Français</option><option value="es">Español</option><option value="pt">Português</option><option value="ar">العربية</option><option value="ko">한국어</option><option value="de">Deutsch</option><option value="it">Italiano</option><option value="nl">Nederlands</option><option value="ja">日本語</option><option value="zh">中文（简体）</option><option value="hi">हिन्दी</option><option value="ur">اردو</option><option value="tr">Türkçe</option><option value="ru">Русский</option><option value="sw">Kiswahili</option><option value="yo">Yorùbá</option><option value="ha">Hausa</option><option value="ig">Asụsụ Igbo</option><option value="bn">বাংলা</option><option value="id">Bahasa Indonesia</option><option value="vi">Tiếng Việt</option><option value="th">ไทย</option><option value="pl">Polski</option><option value="uk">Українська</option></select></label><button className="icon-btn notification-btn" onClick={()=>setTab(profile.role==='admin'?'support':'notifications')}><Bell size={19}/>{unread>0&&<i/>}</button><div className="top-user">{profile.avatar_display_url?<img className="profile-avatar-image small" src={profile.avatar_display_url} alt=""/>:<div className="avatar small">{profile.display_name?.slice(0,1).toUpperCase()}</div>}<span>{profile.display_name}</span></div></div></header><div className="content">{error&&<div className="alert error global-alert"><span>{error}</span><button onClick={()=>setError('')}><X size={16}/></button></div>}

  {tab==='overview'&&profile.role==='admin'&&<><div className="welcome-row"><div><div className="eyebrow">ADMINISTRATOR CONSOLE</div><h2>Good day, {profile.display_name.split(' ')[0]}</h2><p className="muted">Manage simulator customers, fictional balances and support.</p></div><button className="primary" onClick={()=>setTab('customers')}><Plus size={17}/> Add customer</button></div><div className="stats-grid"><Stat icon={Users} label="Total customers" value={String(customers.length)} hint="Admin-created accounts"/><Stat icon={Wallet} label="Simulated funds" value={money(totalSimulated)} hint="Fictional balances only"/><Stat icon={MessageCircle} label="Open conversations" value={String(conversations.filter(c=>['open','pending'].includes(c.status)).length)} hint="Customer support"/><Stat icon={Activity} label="System status" value="Active" hint="Connected to Supabase"/></div><div className="admin-quick-grid"><button onClick={()=>setTab('customers')}><span className="admin-quick-icon"><Users/></span><b>Manage customers</b><small>Create accounts, edit profiles and issue access codes</small><span className="admin-quick-link">Open workspace →</span></button><button onClick={()=>setTab('balances')}><span className="admin-quick-icon"><Wallet/></span><b>Balance controls</b><small>Record credits, debits and set transaction dates</small><span className="admin-quick-link">Open workspace →</span></button><button onClick={()=>setTab('transactions')}><span className="admin-quick-icon"><Activity/></span><b>Transaction history</b><small>Review entries and manage customer visibility</small><span className="admin-quick-link">Open workspace →</span></button><button onClick={()=>setTab('support')}><span className="admin-quick-icon"><MessageCircle/></span><b>Customer support</b><small>Open conversations, reply and review attachments</small><span className="admin-quick-link">Open workspace →</span></button><button onClick={()=>setTab('settings')}><span className="admin-quick-icon"><Settings/></span><b>Brand & content</b><small>Update bank identity, colours and customer notices</small><span className="admin-quick-link">Open workspace →</span></button><button onClick={()=>setTab('security')}><span className="admin-quick-icon"><ShieldCheck/></span><b>Security centre</b><small>Change admin password and review safeguards</small><span className="admin-quick-link">Open workspace →</span></button></div><div className="panel"><div className="panel-heading"><div><h3>Recent customers</h3><p>Latest accounts created in the simulator</p></div><button className="text-btn" onClick={()=>setTab('customers')}>View all</button></div><CustomerTable rows={customers.slice(0,5)} onSelect={id=>{const customer=customers.find(c=>c.id===id);if(customer)startEditCustomer(customer);}}/></div></>}
  {tab==='overview'&&profile.role==='customer'&&<>
    <section className="customer-welcome">
      <div className="customer-welcome-bank-brand">{customerBankLogo?<img src={customerBankLogo} alt={customerBankName+' logo'}/>:<span>{customerBankName.slice(0,1).toUpperCase()}</span>}<b>{customerBankName}</b></div>
      <div className="customer-welcome-identity">{profile.avatar_display_url?<img className="customer-profile-photo" src={profile.avatar_display_url} alt="Profile"/>:<div className="customer-profile-photo customer-profile-fallback">{profile.display_name?.slice(0,1).toUpperCase()||'U'}</div>}<div><h2>Good {new Date().getHours()<12?'morning':new Date().getHours()<18?'afternoon':'evening'}, {profile.display_name.split(' ')[0]}</h2><p>Here’s what’s happening with your account today.</p></div></div>
      <div className="welcome-date"><span>ACCOUNT STATUS</span><b><i/> {account?.account_status||'Active'}</b></div>
    </section>
    <section className="customer-hero">
      <div className="hero-orbit hero-orbit-one"/><div className="hero-orbit hero-orbit-two"/>
      <div className="hero-copy">
        <div className="hero-brandline">{customerBankLogo?<img src={customerBankLogo} alt={customerBankName}/>:<span className="hero-brand-monogram">{customerBankName.slice(0,1)}</span>}<span>{customerBankName}<small>PERSONAL ACCOUNT</small></span></div>
        <div className="hero-balance-label">Active BALANCE <span>·</span> {account?.currency_code||'NGN'}</div>
        <div className="hero-balance-value">{money(Number(account?.simulated_balance||0),account?.currency_code||'NGN')}</div>
        <div className="hero-account-line"><span>{account?.display_account_name||'Everyday account'}</span><b>{account?.account_number||String(account?.account_suffix||'').padStart(10,'0')}</b></div>
        <div className="hero-actions"><button onClick={()=>setTab('transfer')}><ArrowUpRight size={17}/> {t('Make a transfer')}</button><button onClick={()=>setTab('transactions')}><Activity size={17}/> {t('View activity')}</button></div>
      </div>
      <div className="hero-visual" aria-hidden="true"><div className="hero-glass-card"><div className="glass-card-top"><span>{customerBankName}</span><span>Credit CARD</span></div><div className="glass-chip"/><div className="glass-card-number">•••• &nbsp; •••• &nbsp; •••• &nbsp; {account?.card_last4||'0000'}</div><div className="glass-card-bottom"><span>{account?.cardholder_name||profile.display_name}</span><span>{account?.card_expiry||'--/--'}</span></div></div><div className="hero-visual-caption">A clearer view of your money</div></div>
    </section>
    <section className="customer-quick-strip">
      <button onClick={()=>setTab('transfer')}><span className="quick-icon"><ArrowLeftRight/></span><span><b>{t('Transfer money')}</b><small>{language==='fr'?'Effectuer un virement':language==='es'?'Mover fondos':language==='pt'?'Mover fundos':language==='ar'?'تحويل الأموال':'Move funds'}</small></span><ChevronDown/></button>
      <button onClick={()=>setTab('transactions')}><span className="quick-icon"><Activity/></span><span><b>{t('Transactions')}</b><small>{language==='fr'?'Consulter les opérations':language==='es'?'Revisar la actividad de la cuenta':language==='pt'?'Consultar a atividade da conta':language==='ar'?'مراجعة نشاط الحساب':'Review account activity'}</small></span><ChevronDown/></button>
      <button onClick={()=>setTab('support')}><span className="quick-icon"><MessageCircle/></span><span><b>{t('Get support')}</b><small>{language==='fr'?'Nous sommes là pour vous aider':language==='es'?'Estamos aquí para ayudarte':language==='pt'?'Estamos aqui para ajudar':language==='ar'?'نحن هنا للمساعدة':"We're here to help"}</small></span><ChevronDown/></button>
      <button onClick={()=>setTab('notifications')}><span className="quick-icon"><Bell/></span><span><b>{t('Notifications')}</b><small>{unread?`${unread} unread update${unread===1?'':'s'}`:'Your latest account updates'}</small></span><ChevronDown/></button>
      <button onClick={()=>setTab('settings')}><span className="quick-icon"><Settings/></span><span><b>{t('Account settings')}</b><small>Manage your preferences</small></span><ChevronDown/></button>
    </section>
    <section className="customer-pulse-strip" aria-label="Account activity summary">
      <div><span className="pulse-icon pulse-violet"><Activity size={17}/></span><span><small>Recorded activity</small><b>{transactions.length}</b></span></div>
      <div><span className="pulse-icon pulse-coral"><Bell size={17}/></span><span><small>Unread updates</small><b>{unread}</b></span></div>
      <div><span className="pulse-icon pulse-teal"><ShieldCheck size={17}/></span><span><small>Account status</small><b>{account?.account_status||'Active'}</b></span></div>
    </section>
    <section className="customer-overview-grid">
      <div className="customer-main-column">
        <div className="customer-section-heading"><div><span>{language==='fr'?'ACTIVITÉ DU COMPTE':language==='es'?'ACTIVIDAD DE LA CUENTA':language==='pt'?'ATIVIDADE DA CONTA':language==='ar'?'نشاط الحساب':'ACCOUNT ACTIVITY'}</span><h3>{t('Recent transactions')}</h3></div><button onClick={()=>setTab('transactions')}>{t('View all')} <ArrowUpRight size={15}/></button></div>
        <div className="customer-transactions">
          {transactions.length===0?<Empty text="Your recent account activity will appear here."/>:transactions.slice(0,5).map(tx=><div className="customer-transaction-row" key={tx.id}><span className={`customer-tx-icon ${tx.direction}`}>{tx.direction==='in'?<ArrowDownLeft/>:<ArrowUpRight/>}</span><span className="customer-tx-description"><b>{tx.description.replace(/^Simulated transfer:\s*/i,'')}</b><small>{tx.sender_name ? (tx.direction==='in'?'From ':'To ')+tx.sender_name+' · ' : ''}{dateText(tx.occurred_at)}</small></span><span className="customer-tx-status"><small>{tx.direction==='in'?'Credit':'Transfer'}</small></span></div>)}
        </div>
      </div>
      <aside className="customer-side-column">
        <div className="customer-side-heading"><span>YOUR ACCOUNT</span><h3>Account details</h3></div>
        <div className="customer-detail-line"><span>Account type</span><b>{account?.account_type||'Everyday Account'}</b></div>
        <div className="customer-detail-line"><span>Account number</span><b>{account?.account_number||String(account?.account_suffix||'—')}</b></div>
        <div className="customer-detail-line"><span>Country</span><b>{account?.country_name||profile.country_name||'Not set'}</b></div>
        
        <div className="customer-side-footer"><ShieldCheck size={16}/><span>Your account information is managed by the administrator.</span></div>
      </aside>
    </section>
    {account?.bank_banner_url&&<img className="customer-bank-banner" src={account.bank_banner_url} alt="Bank information banner"/>}
  </>}

  {tab==='customers'&&profile.role==='admin'&&<><div className="section-intro"><div><h2>Customer accounts</h2><p>Create and manage access for simulator customers.</p></div></div><div className="two-col"><div className="panel"><div className="panel-heading"><div><h3>Create customer</h3><p>A username and reusable five-digit login code are generated for the customer.</p></div><Users size={20}/></div><form className="stack-form" onSubmit={createCustomer}><label>Customer full name<input value={newCustomer.display_name} onChange={e=>setNewCustomer({...newCustomer,display_name:e.target.value})} minLength={2} maxLength={80} required placeholder="Enter full name"/></label><label>Email address<input type="email" value={newCustomer.email} onChange={e=>setNewCustomer({...newCustomer,email:e.target.value})} required placeholder="customer@example.com"/></label><label>Customer username<input value={newCustomer.username} onChange={e=>setNewCustomer({...newCustomer,username:e.target.value.toLowerCase().replace(/[^a-z0-9._-]/g,'').slice(0,40)})} minLength={3} maxLength={40} pattern="[a-z0-9][a-z0-9._-]{2,39}" required placeholder="e.g. customer01"/></label><p className="form-note">The system generates a reusable five-digit login code after account creation. It is displayed once for security; reset it if it is lost.</p><div className="profile-field-grid"><label>Phone number<input value={newCustomer.phone} onChange={e=>setNewCustomer({...newCustomer,phone:e.target.value})} placeholder="+234…"/></label><label>Country<input value={newCustomer.country_name} onChange={e=>setNewCustomer({...newCustomer,country_name:e.target.value})} required placeholder="Country name"/></label><label>Country code (2 letters)<input value={newCustomer.country_code} onChange={e=>setNewCustomer({...newCustomer,country_code:e.target.value.toUpperCase()})} maxLength={40} placeholder="NG — leave blank to use country default"/></label><label>Currency code (3 letters)<input value={newCustomer.currency_code} onChange={e=>setNewCustomer({...newCustomer,currency_code:e.target.value.toUpperCase()})} maxLength={40} placeholder="NGN — leave blank to use country default"/></label></div><label>Residential / contact address<textarea rows={2} value={newCustomer.address} onChange={e=>setNewCustomer({...newCustomer,address:e.target.value})} placeholder="Customer address"/></label><label>Bank name for this customer<input value={newCustomer.bank_display_name} onChange={e=>setNewCustomer({...newCustomer,bank_display_name:e.target.value})} maxLength={80} required placeholder="e.g. Bubu Bank"/></label><div className="brand-color-controls"><label>Primary bank colour<input type="color" value={newCustomer.brand_primary_color} onChange={e=>setNewCustomer({...newCustomer,brand_primary_color:e.target.value})}/></label><label>Secondary bank colour<input type="color" value={newCustomer.brand_secondary_color} onChange={e=>setNewCustomer({...newCustomer,brand_secondary_color:e.target.value})}/></label></div><label>Bank logo (optional)<input type="file" accept="image/png,image/jpeg,image/webp" onChange={e=>{const file=e.target.files?.[0];if(file&&(!['image/png','image/jpeg','image/webp'].includes(file.type)||file.size>5*1024*1024)){setError('Choose a PNG, JPG or WebP logo up to 5 MB.');return;}setNewCustomerLogo(file||null);}}/>{newCustomerLogo&&<small>{newCustomerLogo.name}</small>}</label><label>Account type<input value={newCustomer.account_type} onChange={e=>setNewCustomer({...newCustomer,account_type:e.target.value})} required placeholder="Everyday Account"/></label><h4>Initial transfer access</h4><div className="setting-row"><div><b>Approve simulated transfers</b><p>Apply this permission as soon as the customer account is created.</p></div><input aria-label="Approve simulated transfers on creation" type="checkbox" checked={newCustomer.transfer_approved} onChange={e=>setNewCustomer({...newCustomer,transfer_approved:e.target.checked})}/></div><label>Transfer PIN (optional — separate from login code)<input type="password" inputMode="numeric" minLength={4} maxLength={6} value={newCustomer.admin_pin} onChange={e=>setNewCustomer({...newCustomer,admin_pin:e.target.value.replace(/\D/g,'').slice(0,6)})} placeholder="Enter 4–6 digits"/></label><p className="form-note">This is the separate Transfer PIN used to authorize simulator transfers. It is securely hashed and is not the customer's five-digit sign-in code.</p><button className="primary" disabled={busy}><Plus size={17}/>{busy?'Creating…':'Create customer'}</button><p className="form-note">Country and currency are set independently for this customer and can be changed later. Currency changes affect display only; they do not convert the simulated balance. No customer self-registration is enabled.</p></form></div><div className="panel pale-panel"><ShieldCheck size={25}/><h3>Account safety</h3><p>Only administrator accounts can create customers. Each new customer receives a username and a five-digit login code shown once after creation.</p><p>Never ask customers to provide real banking passwords, card numbers, OTPs or PINs.</p></div></div>{editingCustomerId&&<div className="panel customer-editor"><div className="panel-heading"><div><h3>Edit customer presentation</h3><p>Everything entered here is shown on that customer's simulator dashboard.</p></div><button type="button" className="text-btn" onClick={()=>setEditingCustomerId('')}>Cancel</button></div><form className="stack-form" onSubmit={saveCustomerProfile}>
  <h4>Customer profile</h4><div className="profile-field-grid"><label>Customer username<input required minLength={3} maxLength={40} pattern="[a-z0-9][a-z0-9._-]{2,39}" value={customerForm.username||''} onChange={e=>setCustomerForm({...customerForm,username:e.target.value.toLowerCase().replace(/[^a-z0-9._-]/g,'')})}/></label><label>Full name<input required value={customerForm.display_name||''} onChange={e=>setCustomerForm({...customerForm,display_name:e.target.value})}/></label><label>Email address<input type="email" value={customerForm.email||''} disabled/></label><label>Phone number<input value={customerForm.phone||''} onChange={e=>setCustomerForm({...customerForm,phone:e.target.value})}/></label><label>Country name<input required value={customerForm.country_name||''} onChange={e=>setCustomerForm({...customerForm,country_name:e.target.value})}/></label><label>Country code (ISO 3166-1 alpha-2)<input required maxLength={2} value={customerForm.country_code||''} onChange={e=>setCustomerForm({...customerForm,country_code:e.target.value.toUpperCase()})}/></label><label>Currency code (ISO 4217)<input required maxLength={3} value={customerForm.currency_code||''} onChange={e=>setCustomerForm({...customerForm,currency_code:e.target.value.toUpperCase()})}/></label></div><button type="button" className="outline" onClick={issueCustomerLoginCode} disabled={busy}>{busy?'Issuing…':'Issue / reset five-digit login code'}</button><p className="form-note">This creates a new five-digit customer sign-in code. The previous code stops working immediately. Copy the new code from the secure message and share it privately. This is separate from the Transfer PIN.</p><p className="form-note">Country and currency are independently configurable. Changing currency changes the display format only; it does not convert or change the simulated balance.</p><label>Address<textarea rows={2} value={customerForm.address||''} onChange={e=>setCustomerForm({...customerForm,address:e.target.value})}/></label>
  <h4>Bank identity for this customer</h4><label>Bank display name<input required maxLength={80} value={customerForm.bank_display_name||''} onChange={e=>setCustomerForm({...customerForm,bank_display_name:e.target.value})} placeholder="Enter this customer's bank name"/></label><div className="brand-color-controls"><label>Primary bank colour<input type="color" value={customerForm.brand_primary_color||'#163b55'} onChange={e=>setCustomerForm({...customerForm,brand_primary_color:e.target.value})}/></label><label>Secondary bank colour<input type="color" value={customerForm.brand_secondary_color||'#287078'} onChange={e=>setCustomerForm({...customerForm,brand_secondary_color:e.target.value})}/></label></div><h4>Profile and bank images</h4><div className="profile-field-grid"><label>Customer profile photo<input type="file" accept="image/png,image/jpeg,image/webp" onChange={e=>uploadCustomerImage('avatar_url',e.target.files?.[0])}/>{customerForm.avatar_preview_url&&<img className="admin-image-preview" src={customerForm.avatar_preview_url} alt="Customer profile preview"/>}</label><label>Bank logo<input type="file" accept="image/png,image/jpeg,image/webp" onChange={e=>uploadCustomerImage('bank_logo_url',e.target.files?.[0])}/>{customerForm.bank_logo_url&&<img className="admin-image-preview logo-preview" src={customerForm.bank_logo_url} alt="Bank logo preview"/>}</label><label>Dashboard banner<input type="file" accept="image/png,image/jpeg,image/webp" onChange={e=>uploadCustomerImage('bank_banner_url',e.target.files?.[0])}/>{customerForm.bank_banner_url&&<img className="admin-image-preview banner-preview" src={customerForm.bank_banner_url} alt="Bank banner preview"/>}</label><label>Simulated card design<input type="file" accept="image/png,image/jpeg,image/webp" onChange={e=>uploadCustomerImage('card_image_url',e.target.files?.[0])}/>{customerForm.card_image_url&&<img className="admin-image-preview banner-preview" src={customerForm.card_image_url} alt="Simulated card preview"/>}</label></div>
  <h4>Account information</h4><div className="profile-field-grid"><label>Account display name<input value={customerForm.display_account_name||''} onChange={e=>setCustomerForm({...customerForm,display_account_name:e.target.value})}/></label><label>Account number<input value={customerForm.account_number||''} onChange={e=>setCustomerForm({...customerForm,account_number:e.target.value})} placeholder="0000000000"/></label><label>Account type<input value={customerForm.account_type||''} onChange={e=>setCustomerForm({...customerForm,account_type:e.target.value})}/></label><label>Account status<select value={customerForm.account_status||'Active'} onChange={e=>setCustomerForm({...customerForm,account_status:e.target.value})}><option>Active</option><option>Inactive</option><option>Restricted</option><option>Closed</option></select></label></div><h4>Transfer permissions and Transfer PIN</h4><div className="setting-row"><div><b>Approve simulated transfers</b><p>Allow this customer to submit simulator transfers after a PIN has been issued.</p></div><input aria-label="Approve simulated transfers" type="checkbox" checked={Boolean(customerForm.transfer_approved)} onChange={e=>setCustomerForm({...customerForm,transfer_approved:e.target.checked})}/></div><label>Issue or replace Transfer PIN<input type="password" inputMode="numeric" maxLength={6} minLength={4} value={customerForm.admin_pin||''} onChange={e=>setCustomerForm({...customerForm,admin_pin:e.target.value.replace(/\D/g,'').slice(0,6)})} placeholder="Set 4–6 digits"/></label><button type="button" className="outline" onClick={issueAdminPin} disabled={busy}>{busy?'Saving…':'Issue PIN to customer'}</button><p className="form-note">The PIN is securely hashed by the backend. It is not displayed again after saving. Share it with the customer through a private channel. Save transfer approval separately with the customer profile.</p><h4>Bank customer service</h4><div className="profile-field-grid"><label>Support phone<input value={customerForm.support_phone||''} onChange={e=>setCustomerForm({...customerForm,support_phone:e.target.value})}/></label><label>Support email<input type="email" value={customerForm.support_email||''} onChange={e=>setCustomerForm({...customerForm,support_email:e.target.value})}/></label><label>Website<input value={customerForm.website_url||''} onChange={e=>setCustomerForm({...customerForm,website_url:e.target.value})} placeholder="https://example.test"/></label></div>
  <h4>Simulated debit card</h4><div className="profile-field-grid"><label>Cardholder name<input value={customerForm.cardholder_name||''} onChange={e=>setCustomerForm({...customerForm,cardholder_name:e.target.value})}/></label><label>Last four display digits only<input inputMode="numeric" maxLength={4} value={customerForm.card_last4||''} onChange={e=>setCustomerForm({...customerForm,card_last4:e.target.value.replace(/\D/g,'').slice(0,4)})} placeholder="1234"/></label><label>Expiry display (MM/YY)<input maxLength={5} value={customerForm.card_expiry||''} onChange={e=>setCustomerForm({...customerForm,card_expiry:e.target.value})} placeholder="MM/YY"/></label><label>Card status<select value={customerForm.card_status||'Inactive'} onChange={e=>setCustomerForm({...customerForm,card_status:e.target.value})}><option>Inactive</option><option>Active (simulated)</option><option>Blocked (simulated)</option></select></label></div><p className="form-note">Never enter or store a full payment card number, CVV, PIN or OTP. Card details here are visual simulator data only.</p>
  <button className="primary" disabled={busy}>{busy?'Saving…':'Save customer presentation'}</button>
</form></div>}<div className="panel"><div className="panel-heading"><div><h3>All customers</h3><p>{customers.length} registered simulator customer(s)</p></div><button className="icon-btn" onClick={loadAdminData}><RefreshCw size={17}/></button></div><CustomerTable rows={customers} onSelect={id=>{const customer=customers.find(c=>c.id===id);if(customer)startEditCustomer(customer);}}/></div>{createdCredentials&&<div className="modal-backdrop"><div className="modal"><button className="modal-close" onClick={()=>setCreatedCredentials(null)}><X/></button><div className="success-mark"><Check/></div><h2>Customer login details</h2><p>Copy these details now. The five-digit code is shown only once and will not be displayed again.</p><div className="credential"><small>Customer username</small><b>{createdCredentials.username}</b></div><div className="credential"><small>Five-digit login code</small><b>{createdCredentials.loginCode}</b><button className="text-btn" onClick={()=>navigator.clipboard.writeText(createdCredentials.loginCode)}>Copy</button></div><div className="credential"><small>Registered email</small><b>{createdCredentials.email}</b></div><button className="primary full" onClick={()=>{navigator.clipboard.writeText(`Username: ${createdCredentials.username}\nFive-digit login code: ${createdCredentials.loginCode}\nRegistered email: ${createdCredentials.email}`);flash('Customer login details copied.');}}>Copy login details</button><p className="form-note">Share the username and code privately. The code cannot be viewed again after closing this message.</p></div></div>}</>}

  {tab==='balances'&&profile.role==='admin'&&<><div className="section-intro"><div><h2>Balance controls</h2><p>Add or subtract fictional funds from a customer's simulator account.</p></div></div><div className="two-col"><div className="panel"><div className="panel-heading"><div><h3>Record account transaction</h3><p>Record an incoming credit or outgoing debit in the customer’s simulator account.</p></div><Wallet/></div><form className="stack-form" onSubmit={adjustBalance}><label>Customer<select value={adjust.customer_id} onChange={e=>setAdjust({...adjust,customer_id:e.target.value})} required><option value="">Select a customer</option>{customers.map(c=><option key={c.id} value={c.id}>{c.display_name} — {c.email}</option>)}</select></label>{selectedCustomer?.account&&<div className="selected-balance"><span>Current balance</span><b>{money(Number(selectedCustomer.account.simulated_balance),selectedCustomer.account.currency_code)}</b></div>}<label>Transaction direction<select value={adjust.direction} onChange={e=>setAdjust({...adjust,direction:e.target.value,description:e.target.value==='in'?'Incoming account credit':'Outgoing account debit'})}><option value="in">Incoming — add to customer balance</option><option value="out">Outgoing — subtract from customer balance</option></select></label><label>Amount<input type="number" min="0.01" step="0.01" value={adjust.amount} onChange={e=>setAdjust({...adjust,amount:e.target.value})} required placeholder="0.00"/></label><label>{adjust.direction==='in'?'Sender name (optional)':'Recipient name (optional)'}<input value={adjust.sender_name} onChange={e=>setAdjust({...adjust,sender_name:e.target.value})} maxLength={100} placeholder={adjust.direction==='in'?'Enter sender name':'Enter recipient name'}/></label><label>Transaction description<input value={adjust.description} onChange={e=>setAdjust({...adjust,description:e.target.value})} required maxLength={160} placeholder="Account credit or payment"/></label><label>Transaction date and time<input type="datetime-local" value={adjust.occurred_at} onChange={e=>setAdjust({...adjust,occurred_at:e.target.value})} required/></label><p className="form-note">The name is optional. If entered, it appears as the sender for incoming funds or recipient for outgoing funds in the customer's notification and transaction history.</p><button className="primary" disabled={busy||!customers.length}>{busy?'Saving…':adjust.direction==='in'?'Record incoming credit':'Record outgoing debit'}</button></form></div><div className="panel pale-panel"><ShieldCheck size={24}/><h3>Audit trail</h3><p>Each balance change is processed by a protected server-side function. The system checks administrator permissions before it changes a simulated balance.</p><p>These operations never connect to a payment processor or banking network.</p></div></div><div className="panel"><div className="panel-heading"><div><h3>Selected customer transaction history</h3><p>All recorded credits and debits remain here, including entries hidden from the customer's recent activity. Hiding an entry never changes the account balance.</p></div><Activity/></div>{!adjust.customer_id?<Empty text="Select a customer above to review their transaction history."/>:adminTransactionsLoading?<Empty text="Loading customer transactions…"/>:adminTransactions.length===0?<Empty text="No transactions have been recorded for this customer."/>:<div className="table-wrap"><table><thead><tr><th>Description</th><th>Sender / source</th><th>Date</th><th>Status</th><th className="right">Amount</th><th>Customer visibility</th><th>Action</th></tr></thead><tbody>{adminTransactions.map(tx=><tr key={tx.id}><td><b>{tx.description}</b></td><td>{tx.sender_name||'—'}</td><td>{dateText(tx.occurred_at)}</td><td>{tx.status||'Simulated'}</td><td className={`right amount ${tx.direction}`}>{tx.direction==='in'?'+':'−'}{money(Number(tx.amount),tx.currency_code||selectedCustomer?.account?.currency_code||'NGN')}</td><td><span className={`status ${tx.is_visible===false?'pending':'good'}`}>{tx.is_visible===false?'Hidden':'Visible'}</span></td><td><button type="button" className={tx.is_visible===false?'text-btn':'text-btn danger'} disabled={busy} onClick={()=>setTransactionCustomerVisibility(tx)}>{tx.is_visible===false?'Restore':'Hide from customer'}</button></td></tr>)}</tbody></table></div>}</div></>}

  {tab==='about'&&profile.role==='customer'&&<><div className="section-intro"><div><h2>About {customerBankName}</h2><p>Bank and customer-service information configured for this account.</p></div></div><div className="two-col"><div className="panel"><div className="panel-heading"><div><h3>{customerBankName}</h3><p>Customer information</p></div>{customerBankLogo?<img className="admin-image-preview logo-preview" src={customerBankLogo} alt={customerBankName+' logo'}/>:<Info size={22}/>}</div><p className="welcome-admin-copy">{aboutNotice.message}</p><div className="credential"><small>Bank name</small><b>{customerBankName}</b></div>{account?.website_url&&<div className="credential"><small>Website</small><b><a href={account.website_url} target="_blank" rel="noreferrer">{account.website_url}</a></b></div>}{account?.support_email&&<div className="credential"><small>Customer support email</small><b><a href={'mailto:'+account.support_email}>{account.support_email}</a></b></div>}{account?.support_phone&&<div className="credential"><small>Customer support phone</small><b><a href={'tel:'+account.support_phone}>{account.support_phone}</a></b></div>}</div><div className="panel pale-panel"><ShieldCheck size={24}/><h3>Account information</h3><div className="credential"><small>Country</small><b>{account?.country_name||'Not provided'}</b></div><div className="credential"><small>Currency</small><b>{account?.currency_code||'Not provided'}</b></div><div className="credential"><small>Account type</small><b>{account?.account_type||'Not provided'}</b></div><div className="credential"><small>Account status</small><b>{account?.account_status||'Active'}</b></div><p className="form-note">For corrections to bank or contact information, please contact customer support.</p></div></div></>}

  {tab==='transfer'&&profile.role==='customer'&&<><div className="section-intro"><div><h2>Transfers</h2><p>Send money to a recipient using their account details.</p></div><span className={`status ${account?.transfer_approved?'good':'pending'}`}>{account?.transfer_approved?'Transfer access approved':'Awaiting administrator approval'}</span></div>{!transferEnabled||(account?.account_status||'Active').toLowerCase()!=='active'?<div className="panel empty-state"><ShieldCheck/><h3>{!transferEnabled?'Transfers are currently paused':'This account is not active'}</h3><p>{!transferEnabled?'Your administrator has temporarily paused transfers.':'Please contact customer care if you believe this account status is incorrect.'}</p></div>:<div className="two-col"><div className="panel transfer-form-panel"><div className="panel-heading"><div><h3>Make a transfer</h3><p>Enter the recipient and payment details.</p></div><ArrowLeftRight/></div><div className="selected-balance"><span>Available balance</span><b>{money(Number(account?.simulated_balance||0),account?.currency_code||'NGN')}</b></div><form className="stack-form" onSubmit={makeTransfer}><label>Transfer type<select value={transfer.transfer_type} onChange={e=>setTransfer({...transfer,transfer_type:e.target.value,recipient_account:'',recipient_country:'',recipient_currency:'',swift_bic:''})}><option value="domestic">{t('Domestic transfer')}</option><option value="international">{t('International transfer')}</option></select></label><label>Beneficiary full name<input value={transfer.recipient_name} onChange={e=>setTransfer({...transfer,recipient_name:e.target.value})} required placeholder="Name on recipient account"/></label><label>Beneficiary bank<input value={transfer.recipient_bank} onChange={e=>setTransfer({...transfer,recipient_bank:e.target.value})} required placeholder="Enter recipient bank"/></label>{transfer.transfer_type==='international'&&<><div className="profile-field-grid"><label>Destination country code<input value={transfer.recipient_country} onChange={e=>setTransfer({...transfer,recipient_country:e.target.value.toUpperCase().slice(0,2)})} required maxLength={2} placeholder="GB"/></label><label>Destination currency code<input value={transfer.recipient_currency} onChange={e=>setTransfer({...transfer,recipient_currency:e.target.value.toUpperCase().slice(0,3)})} required maxLength={3} placeholder="GBP"/></label></div><label>SWIFT / BIC<input value={transfer.swift_bic} onChange={e=>setTransfer({...transfer,swift_bic:e.target.value.toUpperCase().replace(/\s/g,'').slice(0,11)})} required maxLength={11} placeholder="8 or 11 characters"/></label></>}<label>{transfer.transfer_type==='international'?'IBAN / international account number':'Recipient account number'}<input inputMode={transfer.transfer_type==='international'?'text':'numeric'} value={transfer.recipient_account} onChange={e=>setTransfer({...transfer,recipient_account:transfer.transfer_type==='international'?e.target.value.toUpperCase().slice(0,34):e.target.value.replace(/\D/g,'').slice(0,20)})} required minLength={8} maxLength={transfer.transfer_type==='international'?34:20} placeholder={transfer.transfer_type==='international'?'Enter IBAN / account identifier':'Enter account number'}/></label><label>Amount ({account?.currency_code||'NGN'})<input type="number" min="0.01" step="0.01" value={transfer.amount} onChange={e=>setTransfer({...transfer,amount:e.target.value})} required placeholder="0.00"/></label><label>Payment reference<input value={transfer.description} onChange={e=>setTransfer({...transfer,description:e.target.value})} required maxLength={80} placeholder="What is this transfer for?"/></label>{transfer.transfer_type==='international'&&<p className="form-note">International details are collected for demonstration purposes only. No FX conversion, SWIFT message or cross-border payment is sent.</p>}<button className="primary" disabled={busy}>{busy?'Please wait…':'Review transfer'} <ArrowUpRight size={17}/></button></form></div><div className="panel pale-panel"><ShieldCheck size={24}/><h3>Transfer information</h3>{transferDisclosures.preview_message.trim()&&<p>{transferDisclosures.preview_message}</p>}<div className="setting-row"><div><b>Transfer authorisation</b><p>Administrator-issued PIN and account approval are required.</p></div></div></div></div>}</>}

  {tab==='transactions'&&profile.role==='customer'&&<div className="panel"><div className="panel-heading"><div><h3>Transaction history</h3><p>Your account activity.</p></div><button className="icon-btn" onClick={()=>profile&&loadCustomerData(profile.id)}><RefreshCw size={17}/></button></div><TransactionTable rows={transactions} currency={account?.currency_code||'NGN'} showAmounts={false}/></div>}
  {tab==='notifications'&&profile.role==='customer'&&<div className="panel"><div className="panel-heading"><div><h3>Notifications</h3><p>Important account updates and messages.</p></div><Bell/></div>{notifications.length===0?<Empty text="You do not have any notifications yet."/>:<div className="notification-list">{notifications.map(n=><div className={`notification-row ${n.read_at?'':'unread'}`} key={n.id}><div className="notice-dot"/><div><b>{n.title}</b><p>{customerNotificationBody(n.body)}</p><small>{dateText(n.created_at)}</small></div>{!n.read_at&&<button className="text-btn" onClick={async()=>{try{await act({action:'mark_notification_read',notification_id:n.id});setNotifications(old=>old.map(x=>x.id===n.id?{...x,read_at:new Date().toISOString()}:x));}catch(err:any){setError(err.message);}}}>Mark read</button>}</div>)}</div>}</div>}

  {tab==='settings'&&profile.role==='customer'&&<><div className="section-intro"><div><h2>{t('Account settings')}</h2><p>Review your profile, account preferences and available support.</p></div></div><div className="two-col"><div className="panel language-settings-panel"><div className="panel-heading"><div><h3>Language</h3><p>Translate interface labels and guidance. Bank names, transaction details and customer-entered information remain unchanged.</p></div><Settings/></div><label>Interface language<select value={language} onChange={e=>setLanguage(e.target.value)}><option value="en">English</option><option value="fr">Français</option><option value="es">Español</option><option value="pt">Português</option><option value="ar">العربية</option><option value="ko">한국어</option><option value="de">Deutsch</option><option value="it">Italiano</option><option value="nl">Nederlands</option><option value="ja">日本語</option><option value="zh">中文（简体）</option><option value="hi">हिन्दी</option><option value="ur">اردو</option><option value="tr">Türkçe</option><option value="ru">Русский</option><option value="sw">Kiswahili</option><option value="yo">Yorùbá</option><option value="ha">Hausa</option><option value="ig">Asụsụ Igbo</option><option value="bn">বাংলা</option><option value="id">Bahasa Indonesia</option><option value="vi">Tiếng Việt</option><option value="th">ไทย</option><option value="pl">Polski</option><option value="uk">Українська</option></select></label></div><div className="panel"><div className="panel-heading"><div><h3>{t('Personal information')}</h3><p>Details maintained by your account administrator.</p></div><Users/></div><div className="account-details-list"><div><span>Full name</span><b>{profile.display_name}</b></div><div><span>Email address</span><b>{profile.email||'Not provided'}</b></div><div><span>Phone number</span><b>{profile.phone||'Not provided'}</b></div><div><span>Country</span><b>{account?.country_name||profile.country_name||'Not provided'}</b></div></div></div><div className="panel"><div className="panel-heading"><div><h3>{t('Account preferences')}</h3><p>Your current account configuration.</p></div><Settings/></div><div className="account-details-list"><div><span>Account type</span><b>{account?.account_type||'Everyday Account'}</b></div><div><span>Account number</span><b>{account?.account_number||'Not assigned'}</b></div><div><span>Display currency</span><b>{account?.currency_code||'NGN'}</b></div><div><span>Account status</span><b>{account?.account_status||'Active'}</b></div></div></div><div className="panel settings-action-panel"><h3>{t('Security and support')}</h3><p>Keep your sign-in details secure and contact the support team if your account information needs to change.</p><div className="settings-action-row"><button className="outline" onClick={()=>setTab('security')}><ShieldCheck size={16}/> Security & password</button><button className="outline" onClick={()=>setTab('notifications')}><Bell size={16}/> Notifications</button><button className="outline" onClick={()=>setTab('support')}><MessageCircle size={16}/> Contact support</button></div></div></div></>}

  {tab==='security'&&profile.role==='customer'&&<div className="two-col"><div className="panel"><div className="panel-heading"><div><h3>Security & access</h3><p>Manage sign-in credentials and review administrator-issued transfer access.</p></div><ShieldCheck/></div><div className="setting-row"><div><b>Transfer PIN</b><p>{profile.demo_pin_set_at?'An administrator has issued a PIN for this account.':'No PIN has been issued yet. Contact customer support.'}</p></div><span className={`status ${profile.demo_pin_set_at?'good':'pending'}`}>{profile.demo_pin_set_at?'Issued by admin':'Not issued'}</span></div><Divider/><form className="stack-form" onSubmit={changePassword}><h4>Change account password</h4><label>New password<input type="password" minLength={10} value={newPassword} onChange={e=>setNewPassword(e.target.value)} required placeholder="At least 10 characters" autoComplete="new-password"/></label><label>Confirm new password<input type="password" minLength={10} value={confirmPassword} onChange={e=>setConfirmPassword(e.target.value)} required placeholder="Enter it again" autoComplete="new-password"/></label><button className="outline">Update password</button></form></div><div className="panel pale-panel"><ShieldCheck size={25}/><h3>Your security</h3><p>Your transfer PIN is issued and managed by the administrator. Customer accounts cannot create or change it.</p><p>Never share your sign-in password or administrator-issued Transfer PIN.</p></div></div>}

  {tab==='support'&&<div className="support-layout"><div className="panel support-list"><div className="panel-heading"><div><h3>{profile.role==='admin'?'Support inbox':'Your conversations'}</h3><p>{profile.role==='admin'?'Select a customer conversation':'Talk to customer support'}</p></div><MessageCircle/></div>{profile.role==='customer'?<button className="primary full" onClick={startChat}><Plus size={16}/> Open customer care chat</button>:null}{(profile.role==='admin'?conversations:conversations.filter(c=>c.customer_id===profile.id)).map(c=><button key={c.id} className={`conversation-item ${activeConversation===c.id?'chosen':''}`} onClick={async()=>{setActiveConversation(c.id);await loadMessages(c.id);}}><span className="avatar">{(c.customer?.display_name||'C').slice(0,1)}</span><span><b>{profile.role==='admin'?c.customer?.display_name||'Customer':'Customer care'}</b><small>{c.status} · {dateText(c.last_message_at)}</small></span></button>)}{(profile.role==='admin'?conversations.length:conversations.filter(c=>c.customer_id===profile.id).length)===0&&<Empty text="No conversations yet."/>}</div><div className="panel chat-panel"><div className="chat-heading"><div><h3>{activeConversation?(profile.role==='admin'?conversations.find(c=>c.id===activeConversation)?.customer?.display_name:'Customer care'):'Conversation'}</h3><p>Messages are visible only to the customer and authorized administrators.</p></div>{activeConversation?<button type="button" className="icon-btn danger" title="Delete conversation" onClick={deleteConversation} disabled={busy}><Trash2 size={17}/></button>:<CircleHelp/>}</div><div className="chat-messages">{!activeConversation?<Empty text={profile.role==='admin'?'Choose a conversation to reply.':'Open a chat to contact customer care.'}/>:messages.map(m=><div key={m.id} className={`message-bubble ${m.sender_id===profile.id?'mine':''}`}>{m.attachment_url&&<a href={m.attachment_url} target="_blank" rel="noreferrer"><img className="chat-attachment" src={m.attachment_url} alt={m.attachment_name||"Chat attachment"}/></a>}{m.body!=='Image attachment'&&<p>{m.body}</p>}<small>{dateText(m.created_at)}</small></div>)}</div>{activeConversation&&<form className="chat-compose" onSubmit={sendMessage}><input value={chatText} onChange={e=>setChatText(e.target.value)} placeholder="Write a message…" maxLength={4000}/><label className="chat-attach" title="Send image"><Paperclip size={18}/><input type="file" accept="image/jpeg,image/png,image/webp,image/gif" onChange={e=>{sendChatImage(e.target.files?.[0]);e.currentTarget.value="";}} disabled={busy}/></label><button className="primary" disabled={!chatText.trim()||busy}><Send size={17}/></button></form>}</div></div>}

  {tab==='settings'&&profile.role==='admin'&&<><div className="section-intro"><div><h2>Application settings</h2><p>Control the display name and customer-facing notices.</p></div></div><div className="two-col"><div className="panel"><div className="panel-heading"><div><h3>Brand and notices</h3><p>Use fictional demo brand names and logos only. Do not imitate or impersonate a real bank or financial institution.</p></div><Settings/></div><form className="stack-form" onSubmit={e=>{e.preventDefault();saveNotice('brand_config',{name:brandName.trim(),logo_url:brandLogoUrl || null,primary_color:brandPrimary,secondary_color:brandSecondary,sidebar_color:sidebarColor});}}><label>Bank name<input value={brandName} onChange={e=>setBrandName(e.target.value)} maxLength={60} required placeholder="Enter the bank name"/></label><div className="brand-color-controls"><label>Primary brand colour<input type="color" value={brandPrimary} onChange={e=>setBrandPrimary(e.target.value)}/><small>Main colour for the account board and navigation.</small></label><label>Secondary brand colour<input type="color" value={brandSecondary} onChange={e=>setBrandSecondary(e.target.value)}/><small>Supporting colour for gradients and highlights.</small></label></div><div className="sidebar-colour-setting"><label>Customer sidebar colour<select value={sidebarColor} onChange={e=>setSidebarColor(e.target.value)}><option value="auto">Use bank primary colour (default)</option><option value={brandPrimary}>Use primary brand colour</option><option value={brandSecondary}>Use secondary brand colour</option><option value="#163b55">Classic navy</option><option value="#174b3b">Forest green</option><option value="#563b70">Royal plum</option></select></label><label>Custom sidebar colour<input type="color" value={sidebarColor==='auto'?brandPrimary:sidebarColor} onChange={e=>setSidebarColor(e.target.value)}/><small>Choose a custom colour, or return to automatic bank branding.</small></label></div><label>Bank logo<input type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" onChange={e=>uploadBankBrandLogo(e.target.files?.[0])}/>{brandLogoUrl&&<img className="admin-image-preview logo-preview" src={brandLogoUrl} alt="Current bank logo"/>}</label><button className="outline" disabled={busy}>Save bank identity</button></form><Divider/><form className="stack-form" onSubmit={e=>{e.preventDefault();saveNotice('welcome_notice',welcomeNotice);}}><h4>Welcome notice</h4><p className="form-note">Customers see only the message entered here in the welcome popup. Add or edit the simulator warning in this message whenever needed.</p><label>Message<textarea rows={3} value={welcomeNotice.message} onChange={e=>setWelcomeNotice({...welcomeNotice,message:e.target.value})}/></label><button className="outline">Save welcome notice</button></form><Divider/><form className="stack-form" onSubmit={e=>{e.preventDefault();saveNotice('about_notice',aboutNotice);}}><h4>About Us message</h4><p className="form-note">This message is shown on the customer About Us page and can be tailored to the bank identity. Keep required legal and service information accurate.</p><label>About Us message<textarea rows={5} maxLength={3000} value={aboutNotice.message} onChange={e=>setAboutNotice({...aboutNotice,message:e.target.value})}/></label><button className="outline">Save About Us message</button></form><Divider/><form className="stack-form" onSubmit={e=>{e.preventDefault();saveNotice('privacy_notice',privacyNotice);}}><h4>Privacy notice</h4><p className="form-note">This message is shown in the customer privacy notice. Update it to accurately describe the information this bank portal handles.</p><label>Privacy notice message<textarea rows={5} maxLength={3000} value={privacyNotice.message} onChange={e=>setPrivacyNotice({...privacyNotice,message:e.target.value})}/></label><button className="outline">Save privacy notice</button></form><Divider/><form className="stack-form" onSubmit={e=>{e.preventDefault();saveNotice('transfer_notice',transferNotice);}}><h4>Transfer notice</h4><label>Title<input value={transferNotice.title} onChange={e=>setTransferNotice({...transferNotice,title:e.target.value})}/></label><label>Message<textarea rows={3} value={transferNotice.message} onChange={e=>setTransferNotice({...transferNotice,message:e.target.value})}/></label><button className="outline">Save transfer notice</button></form><Divider/><form className="stack-form" onSubmit={e=>{e.preventDefault();saveNotice('transfer_disclosures',transferDisclosures);}}><h4>Transfer preview</h4><p className="form-note">Edit the optional message shown in the customer’s Transfer information panel. Leave it blank to show no extra message. The PIN step already explains that this is a simulator.</p><label>Transfer preview message<textarea rows={3} maxLength={500} value={transferDisclosures.preview_message} onChange={e=>setTransferDisclosures({...transferDisclosures,preview_message:e.target.value})}/></label><button className="outline">Save transfer preview</button></form></div><div className="panel"><div className="panel-heading"><div><h3>Transfer controls</h3><p>Enable or pause simulated transfers.</p></div><ArrowLeftRight/></div><div className="setting-row"><div><b>Allow simulated transfers</b><p>Customers can create fictional outgoing transfers.</p></div><button className={`toggle ${transferEnabled?'on':''}`} onClick={()=>{const next=!transferEnabled;setTransferEnabled(next);saveNotice('transfer_config',{enabled:next,require_demo_pin:true});}} aria-label="Toggle simulated transfers"><span/></button></div><div className="callout"><ShieldCheck/><p>The transfer engine uses the protected Supabase function and a simulator-only PIN check. No external payment provider is configured.</p></div></div></div></>}

  {tab==='transactions'&&profile.role==='admin'&&<div className="panel"><div className="panel-heading"><div><h3>Selected customer history</h3><p>Review transaction records and account notifications for one customer. Deleting a record removes its linked notification but does not change the balance.</p></div><Activity/></div><label>Customer account<select value={adjust.customer_id} onChange={e=>setAdjust({...adjust,customer_id:e.target.value})}><option value="">Select a customer</option>{customers.map(c=><option key={c.id} value={c.id}>{c.display_name} — {c.email||c.username}</option>)}</select></label>{!adjust.customer_id?<Empty text="Choose a customer to view transaction history and notifications."/>:adminTransactionsLoading?<Empty text="Loading customer records…"/>:<><div className="panel-heading"><div><h3>Transaction history</h3><p>{adminTransactions.length} transaction record(s)</p></div></div>{adminTransactions.length===0?<Empty text="No transactions found."/>:<div className="table-wrap"><table><thead><tr><th>Description</th><th>Sender / source</th><th>Date</th><th>Direction</th><th>Amount</th><th>Visibility</th><th>Actions</th></tr></thead><tbody>{adminTransactions.map(tx=><tr key={tx.id}><td>{tx.description}</td><td>{tx.sender_name||'—'}</td><td>{dateText(tx.occurred_at)}</td><td>{tx.direction==='in'?'Credit':'Debit'}</td><td>{money(Number(tx.amount),tx.currency_code||selectedCustomer?.account?.currency_code||'NGN')}</td><td>{tx.is_visible===false?'Hidden':'Visible'}</td><td><div className="inline-actions"><button className="text-btn" disabled={busy} onClick={()=>setTransactionCustomerVisibility(tx)}>{tx.is_visible===false?'Restore':'Hide'}</button><button className="text-btn danger-text" disabled={busy} onClick={()=>deleteCustomerTransaction(tx)}><Trash2 size={14}/> Delete</button></div></td></tr>)}</tbody></table></div>}<Divider/><div className="panel-heading"><div><h3>Customer notifications</h3><p>{adminNotifications.length} notification(s), including linked transaction notices</p></div></div>{adminNotifications.length===0?<Empty text="No notifications found for this customer."/>:<div className="notification-list">{adminNotifications.map(notice=><div className="notification-row" key={notice.id}><span className="notification-icon"><Bell size={17}/></span><div className="notification-copy"><b>{notice.title}</b><p>{notice.body}</p><small>{dateText(notice.created_at)}{notice.transaction_id?' · Linked transaction':''}</small></div><button className="text-btn danger-text" disabled={busy} onClick={()=>{if(notice.transaction_id){const linked=adminTransactions.find(tx=>tx.id===notice.transaction_id);if(linked)deleteCustomerTransaction(linked);else setError('The linked transaction is not present in the current history. Refresh the customer history and try again.');}else deleteCustomerNotification(notice);}}>{notice.transaction_id?'Delete linked transaction':'Delete notification'}</button></div>)}</div>}</>}</div>}
  {tab==='security'&&profile.role==='admin'&&<div className="two-col"><div className="panel"><div className="panel-heading"><div><h3>Administrator password</h3><p>Update the password for your current administrator account.</p></div><ShieldCheck/></div><form className="stack-form" onSubmit={changePassword}><label>New password<input type="password" autoComplete="new-password" minLength={10} value={newPassword} onChange={e=>setNewPassword(e.target.value)} required placeholder="At least 10 characters"/></label><label>Confirm password<input type="password" autoComplete="new-password" minLength={10} value={confirmPassword} onChange={e=>setConfirmPassword(e.target.value)} required placeholder="Enter it again"/></label><button className="primary" disabled={busy}>Update password</button></form></div><div className="panel"><h3>Security safeguards</h3><p><ShieldCheck/> Customer login codes are hashed and login attempts are rate-limited.</p><p><ShieldCheck/> Privileged actions are checked by server-side functions.</p><p><ShieldCheck/> Database Row Level Security restricts access to records.</p><p><Info/> HaveIBeenPwned leaked-password protection requires Supabase Pro or above and is not enabled.</p><p className="form-note">Five-digit customer access codes are reusable until reset. They are not one-time passwords.</p><button className="outline" onClick={()=>setTab('customers')}>Manage customer access codes</button></div></div>}

  {tab==='activity'&&profile.role==='admin'&&<div className="panel"><div className="panel-heading"><div><h3>Recent activity</h3><p>Administrative actions recorded by the simulator.</p></div><Activity/></div><ActivityList/></div>}
  </div></main>{profile.role==='customer'&&<CustomerTrustExperience compact bankName={customerBankName} supportEmail={account?.support_email||undefined} supportPhone={account?.support_phone||undefined} aboutMessage={aboutNotice.message} privacyMessage={privacyNotice.message}/>}{toast&&<div className="toast"><Check size={17}/>{toast}</div>}{showTransferPreview&&<div className="modal-backdrop"><div className="modal"><button className="modal-close" onClick={()=>setShowTransferPreview(false)}><X/></button><div className="success-mark"><ArrowLeftRight/></div><h2>Review transfer details</h2><p>Check the information below before continuing to the administrator-issued passcode step.</p>{transferDisclosures.preview_message.trim()&&<p className="form-note">{transferDisclosures.preview_message}</p>}<div className="credential"><small>Recipient</small><b>{transfer.recipient_name}</b></div><div className="credential"><small>Bank and account</small><b>{transfer.recipient_bank} · {transfer.recipient_account}</b></div>{transfer.transfer_type==='international'&&<><div className="credential"><small>Destination</small><b>{transfer.recipient_country} · {transfer.recipient_currency}</b></div><div className="credential"><small>SWIFT / BIC</small><b>{transfer.swift_bic}</b></div></>}<div className="credential"><small>Amount</small><b>{money(Number(transfer.amount),account?.currency_code||'NGN')}</b></div><div className="credential"><small>Reference</small><b>{transfer.description}</b></div><button className="primary full" onClick={continueFromTransferPreview}>Continue</button><button className="outline full" onClick={()=>setShowTransferPreview(false)}>Edit details</button></div></div>}{showPinPrompt&&<div className="modal-backdrop"><div className="modal"><button className="modal-close" onClick={()=>{setShowPinPrompt(false);setError('');}}><X/></button><div className="success-mark"><ShieldCheck/></div><h2>{t('Transfer passcode')}</h2>{error&&<div className="alert error">{error}</div>}<p>Enter the administrator-issued passcode to continue. This passcode is required to continue with your account activity.</p><label>Transfer passcode<input autoFocus inputMode="numeric" type="password" maxLength={6} value={transfer.pin} onChange={e=>setTransfer({...transfer,pin:e.target.value.replace(/\D/g,'')})} placeholder="Enter your passcode"/></label><button className="primary full" disabled={busy||!/^\d{4,6}$/.test(transfer.pin)} onClick={verifyTransferPin}>{busy?'Checking…':t('Continue')}</button><button className="outline full" onClick={()=>{setShowPinPrompt(false);setError('');}}>{t('Cancel')}</button></div></div>}{showTransferConfirm&&<div className="modal-backdrop"><div className="modal"><button className="modal-close" onClick={()=>{setShowTransferConfirm(false);setError('');}}><X/></button><div className="success-mark"><ArrowLeftRight/></div><h2>{transferNotice.title||'Transfer confirmation'}</h2>{error&&<div className="alert error">{error}</div>}<p>{transferNotice.message}</p><p className="form-note">The information shown here reflects the current account records available for this account.</p><div className="credential"><small>Recipient</small><b>{transfer.recipient_name}</b></div><div className="credential"><small>Bank and account</small><b>{transfer.recipient_bank} · {transfer.recipient_account}</b></div>{transfer.transfer_type==='international'&&<><div className="credential"><small>Destination</small><b>{transfer.recipient_country} · {transfer.recipient_currency}</b></div><div className="credential"><small>SWIFT / BIC</small><b>{transfer.swift_bic}</b></div></>}<div className="credential"><small>Amount</small><b>{money(Number(transfer.amount),account?.currency_code||'NGN')}</b></div><button className="primary full" disabled={busy} onClick={confirmTransfer}>{busy?'Processing…':'Confirm transfer'}</button><button className="outline full" onClick={()=>setShowTransferConfirm(false)}>Cancel</button></div></div>}{showWelcome&&<div className="welcome-modal-backdrop" role="presentation"><section className="welcome-modal" role="dialog" aria-modal="true" aria-labelledby="welcome-modal-title"><div className="welcome-modal-icon"><ShieldCheck size={24}/></div><span className="welcome-modal-kicker">ACCOUNT INFORMATION</span><h2 id="welcome-modal-title">Welcome</h2><div className="welcome-modal-message">{welcomeNotice.message?.trim()||"Please review this important account information before continuing."}</div><SimulatorDisclosure/><button className="primary full welcome-modal-continue" onClick={async()=>{setShowWelcome(false);try{await act({action:'mark_welcome_seen'});if(profile){setProfile({...profile,welcome_seen_at:new Date().toISOString()});}}catch(err:any){setError(err.message);}}}>Continue to account</button></section></div>}</div>;
}

function CustomerTrustExperience({compact=false,bankName='Your Bank',supportEmail,supportPhone,aboutMessage,privacyMessage}:{compact?:boolean;bankName?:string;supportEmail?:string;supportPhone?:string;aboutMessage:string;privacyMessage:string}){
  const [panel,setPanel]=useState<'about'|'privacy'|'cookies'|'security'|'terms'|null>(null);
  const [consent,setConsent]=useState<string>(()=>{try{return localStorage.getItem('bank-app-cookie-choice')||'';}catch{return '';}});
  const saveChoice=(choice:'essential'|'all')=>{try{localStorage.setItem('bank-app-cookie-choice',choice);}catch{}setConsent(choice);};
  const contact=[supportEmail,supportPhone].filter(Boolean).join(' · ');
  const copy={
    about:{title:`About ${bankName}`,body:aboutMessage+(contact?'\n\nCustomer-care contact: '+contact+'.':'')},
    privacy:{title:'Privacy notice',body:privacyMessage},
    cookies:{title:'Cookie and local storage notice',body:'Essential browser storage is used to maintain the sign-in session, remember your language preference and save your cookie choice. These functions are necessary for the portal to work. This customer interface does not intentionally enable advertising cookies or third-party analytics. The current optional-cookie category is not active. Your choice is saved in this browser and can be changed by clearing this site’s local storage.'},
    security:{title:'Security information',body:'Use a unique password and keep it private. Sign out when using a shared device, keep your browser and operating system updated, and contact customer care if you notice unexpected account activity. Account access is controlled by sign-in and account permissions. Never share your password or administrator-issued Transfer PIN. No security system can guarantee absolute protection.'},
    terms:{title:'Terms of use',body:'Please review every account balance, card detail, transaction record and instruction carefully before taking any action. Make sure you understand what an entry means and that the information is correct. If anything is unclear, do not proceed; contact customer care for an explanation. Keep your access credentials private and report unexpected activity promptly. This portal is a demonstration environment; displayed balances, cards and transactions are not evidence of real funds or completed payments.'}
  };
  return <section className={`customer-trust-experience ${compact?'is-compact':''}`} aria-label="Customer information and policies">
    <div className="trust-footer-main"><div className="trust-footer-brand"><span className="trust-shield"><ShieldCheck size={18}/></span><div><b>{bankName}</b><small>Customer information centre</small></div></div><div className="trust-footer-links"><button onClick={()=>setPanel('about')}>About us</button><button onClick={()=>setPanel('privacy')}>Privacy notice</button><button onClick={()=>setPanel('security')}>Security</button><button onClick={()=>setPanel('cookies')}>Cookie policy</button><button onClick={()=>setPanel('terms')}>Terms of use</button><button onClick={()=>setPanel('terms')}>Important information</button></div></div>
    <div className="trust-footer-bottom"><span>© {new Date().getFullYear()} {bankName}. Customer information centre.</span><span><ShieldCheck size={13}/> Account access & privacy information</span></div>
    {!consent&&<div className="cookie-consent" role="region" aria-label="Cookie preferences"><div className="cookie-copy"><b>Your privacy matters</b><p>Essential browser storage keeps sign-in and language preferences working. Read the <button onClick={()=>setPanel('cookies')}>cookie policy</button> to learn more.</p></div><div className="cookie-actions"><button className="cookie-essential" onClick={()=>saveChoice('essential')}>Essential only</button><button className="cookie-accept" onClick={()=>saveChoice('all')}>Accept all</button></div></div>}
    {panel&&<div className="trust-modal-backdrop" role="presentation" onClick={()=>setPanel(null)}><section className="trust-modal" role="dialog" aria-modal="true" aria-labelledby="trust-modal-title" onClick={e=>e.stopPropagation()}><button className="trust-modal-close" aria-label="Close" onClick={()=>setPanel(null)}><X size={19}/></button><div className="trust-modal-icon"><ShieldCheck size={22}/></div><span className="trust-modal-kicker">{bankName.toUpperCase()} · CUSTOMER INFORMATION</span><h2 id="trust-modal-title">{copy[panel].title}</h2><p>{copy[panel].body}</p>{contact&&<div className="trust-contact-line"><b>Customer care</b><span>{contact}</span></div>}{panel==='cookies'&&!consent&&<div className="cookie-modal-actions"><button className="cookie-essential" onClick={()=>{saveChoice('essential');setPanel(null);}}>Essential only</button><button className="cookie-accept" onClick={()=>{saveChoice('all');setPanel(null);}}>Accept all</button></div>}<button className="trust-modal-done" onClick={()=>setPanel(null)}>Close</button></section></div>}
  </section>;
}

function Brand({name,logoUrl,showTagline=true}:{name:string;logoUrl?:string;showTagline?:boolean}){return <div className="brand">{logoUrl?<img className="brand-logo-image" src={logoUrl} alt={name+' logo'}/>:<div className="brand-mark"><span>{name.slice(0,1).toUpperCase()}</span></div>}<div><b>{name}</b>{showTagline&&<small>FICTIONAL SIMULATOR</small>}</div></div>}
function SimulatorDisclosure(){return <div className="disclosure"><ShieldCheck size={15}/><span>Fictional simulator only. No real bank, real funds, or real payment processing.</span></div>}
function Stat({icon:Icon,label,value,hint}:{icon:any;label:string;value:string;hint:string}){return <div className="stat-card"><div className="stat-top"><span>{label}</span><Icon size={19}/></div><strong>{value}</strong><small>{hint}</small></div>}
function CustomerTable({rows,onSelect}:{rows:(Profile&{account?:Account})[];onSelect?:(id:string)=>void}){return rows.length===0?<Empty text="No customers have been created yet."/>:<div className="table-wrap"><table><thead><tr><th>Customer</th><th>Email</th><th>Simulated balance</th><th>PIN status</th><th></th></tr></thead><tbody>{rows.map(r=><tr key={r.id}><td><div className="table-person">{r.avatar_display_url?<img className="table-avatar-image" src={r.avatar_display_url} alt=""/>:<span className="avatar">{r.display_name?.slice(0,1)}</span>}<b>{r.display_name}</b></div></td><td>{r.email||'—'}</td><td>{r.account?money(Number(r.account.simulated_balance),r.account.currency_code):'Account pending'}</td><td><span className={`status ${r.demo_pin_set_at?'good':'pending'}`}>{r.demo_pin_set_at?'PIN set':'PIN not set'}</span></td><td>{onSelect&&<button className="text-btn" onClick={()=>onSelect(r.id)}>Manage</button>}</td></tr>)}</tbody></table></div>}
function TransactionTable({rows,currency,showAmounts=true}:{rows:Tx[];currency:string;showAmounts?:boolean}){return rows.length===0?<Empty text="No account transactions yet."/>:<div className="table-wrap"><table><thead><tr><th>Description</th><th>Sender / source</th><th>Date</th><th>Type</th>{showAmounts&&<th className="right">Amount</th>}</tr></thead><tbody>{rows.map(r=><tr key={r.id}><td><div className="transaction-name"><span className={'tx-icon '+r.direction}>{r.direction==='in'?<ArrowDownLeft size={17}/>:<ArrowUpRight size={17}/>}</span><b>{r.description.replace(/^Simulated transfer:\s*/i,'')}</b></div></td><td>{r.sender_name||'—'}</td><td>{dateText(r.occurred_at)}</td><td><span className="status good">{r.direction==='in'?'Credit':'Transfer'}</span></td>{showAmounts&&<td className={'right amount '+r.direction}>{r.direction==='in'?'+':'−'}{money(Number(r.amount),r.currency_code||currency)}</td>}</tr>)}</tbody></table></div>}
function Empty({text}:{text:string}){return <div className="empty-state"><div className="empty-icon"><Activity/></div><p>{text}</p></div>}
function Divider(){return <div className="section-divider"/>}
function ActivityList(){const [items,setItems]=useState<any[]>([]);const [loading,setLoading]=useState(true);useEffect(()=>{if(!supabase)return;supabase.from('activity_logs').select('*').order('created_at',{ascending:false}).limit(30).then(({data})=>{setItems(data||[]);setLoading(false);});},[]);if(loading)return <Empty text="Loading activity…"/>;return items.length===0?<Empty text="No administrative activity recorded yet."/>:<div className="activity-list">{items.map(x=><div key={x.id}><span className="activity-dot"/><div><b>{String(x.action).replaceAll('_',' ')}</b><p>{x.details?.display_name||x.details?.email||'Simulator management action'}</p><small>{dateText(x.created_at)}</small></div></div>)}</div>}