import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  CalendarDays, Check, Clock3, CreditCard, LogOut, MapPin, Plus,
  Search, Scissors, ShieldCheck, Sparkles, Users, X
} from 'lucide-react';
import { supabase } from './supabase';

const pages = [
  ['dashboard', 'Overview'], ['appointments', 'Appointments'], ['customers', 'Customers'],
  ['staff', 'Staff & invitations'], ['services', 'Services'], ['payments', 'Payments'], ['reports', 'Reports']
];
const emptyData = { customers: [], staff: [], services: [], appointments: [], payments: [] };
const demoData = {
  customers: [
    { id: 'c1', name: 'Aanya Sharma', phone: '+91 98765 43210', email: 'aanya@example.com', notes: '' },
    { id: 'c2', name: 'Riya Nair', phone: '+91 98765 43211', email: 'riya@example.com', notes: '' }
  ],
  staff: [{ id: 't1', name: 'Meera Kapoor', role: 'Therapist', phone: '+91 98765 40001', email: '', active: true }],
  services: [
    { id: 's1', name: 'Signature massage', category: 'Massage', duration_minutes: 60, price: 1499, active: true },
    { id: 's2', name: 'Aromatherapy facial', category: 'Facial', duration_minutes: 45, price: 1299, active: true }
  ],
  appointments: [
    { id: 'a1', customer_id: 'c1', staff_id: 't1', service_id: 's1', appointment_date: new Date().toISOString().slice(0, 10), appointment_time: '15:00', status: 'Confirmed', reminder_at: '', notes: '' }
  ],
  payments: [{ id: 'p1', appointment_id: 'a1', customer_id: 'c1', amount: 1499, method: 'Cash', status: 'Paid', paid_at: new Date().toISOString() }],
  booking_requests: []
};
const demoDirectory = [
  { id: 'spa1', name: 'Serene Wellness Spa', area: 'Indiranagar, Bengaluru', phone: '+91 90000 00001', description: 'A calm space for relaxation and wellness.', services: [{ id: 'spa1-service', name: 'Full body massage', category: 'Massage', duration_minutes: 60, price: 1499, active: true }] },
  { id: 'spa2', name: 'Urban Escape Spa', area: 'Koramangala, Bengaluru', phone: '+91 90000 00002', description: 'Personalised spa experiences in the city.', services: [{ id: 'spa2-service', name: 'Aromatherapy', category: 'Massage', duration_minutes: 60, price: 1799, active: true }] },
  { id: 'spa3', name: 'Bliss Therapy Studio', area: 'HSR Layout, Bengaluru', phone: '+91 90000 00003', description: 'Professional therapists and a peaceful ambience.', services: [{ id: 'spa3-service', name: 'Deep tissue massage', category: 'Massage', duration_minutes: 60, price: 1999, active: true }] }
];
const currency = amount => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(Number(amount || 0));
const localDate = value => {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  date.setMinutes(date.getMinutes() - date.getTimezoneOffset());
  return date.toISOString().slice(0, 10);
};
const dateToday = () => localDate(new Date());
const localKey = 'spa-connect-workspace-v1';
const directoryKey = 'sc-spas';
const marketplaceBookingsKey = 'sc-bookings';
const tableNames = Object.keys(emptyData);
const fieldLabel = (value, list, idKey = 'id', labelKey = 'name') => list.find(item => item[idKey] === value)?.[labelKey] || '—';
const errorText = error => error?.message || 'Something went wrong. Please try again.';

function readDemoData() {
  try {
    const saved = localStorage.getItem(localKey);
    return saved ? { ...emptyData, ...JSON.parse(saved) } : demoData;
  } catch (error) {
    console.error('Unable to read the demo workspace from browser storage.', error);
    return demoData;
  }
}

function readDemoDirectory() {
  try {
    const saved = localStorage.getItem(directoryKey);
    return saved ? JSON.parse(saved).map(spa => ({
      ...spa,
      services: [{ id: `${spa.id}-service`, name: spa.type, category: spa.type, duration_minutes: 60, price: Number(spa.price), active: true }]
    })) : demoDirectory;
  } catch (error) {
    console.error('Unable to read spa listings from browser storage.', error);
    return demoDirectory;
  }
}

function readMarketplaceBookings() {
  try {
    return JSON.parse(localStorage.getItem(marketplaceBookingsKey) || '[]');
  } catch (error) {
    console.error('Unable to read booking requests from browser storage.', error);
    return [];
  }
}

function AuthGate({ onAuthenticate, onCancel, busy, message }) {
  const [register, setRegister] = useState(false);
  const [form, setForm] = useState({ email: '', password: '', business: '' });
  const change = event => setForm({ ...form, [event.target.name]: event.target.value });
  const submit = event => {
    event.preventDefault();
    onAuthenticate(register ? 'signup' : 'login', form);
  };
  return <main className="auth-wrap"><section className="auth-card">
    <div className="logo">SC</div><span className="eyebrow">YOUR SALON WORKSPACE</span>
    {onCancel && <button className="text-button auth-back" onClick={onCancel}>← Back to spa directory</button>}
    <h1>{register ? 'Create your workspace' : 'Welcome back'}</h1>
    <p className="muted">{register ? 'Start managing appointments, customers and your team.' : 'Sign in to manage your spa or salon.'}</p>
    {message && <div className="notice">{message}</div>}
    <form className="stack" onSubmit={submit}>
      {register && <label>Business name<input name="business" required value={form.business} onChange={change} autoComplete="organization" /></label>}
      <label>Email<input name="email" type="email" required value={form.email} onChange={change} autoComplete="email" /></label>
      <label>Password<input name="password" type="password" required minLength="8" value={form.password} onChange={change} autoComplete={register ? 'new-password' : 'current-password'} /></label>
      <button className="primary full" disabled={busy}>{busy ? 'Please wait…' : register ? 'Create account' : 'Sign in'}</button>
    </form>
    <button className="text-button" onClick={() => setRegister(!register)}>{register ? 'Already have an account? Sign in' : 'New to SPA CONNECT? Create an account'}</button>
    <small className="auth-foot"><ShieldCheck size={14} /> Workspace data is private to your signed-in account.</small>
  </section></main>;
}

export default function App() {
  const isDemo = import.meta.env.DEV && !supabase;
  const needsConfiguration = !supabase && !import.meta.env.DEV;
  const [data, setData] = useState(() => supabase ? emptyData : readDemoData());
  const [page, setPage] = useState(() => supabase ? 'explore' : 'dashboard');
  const [authOpen, setAuthOpen] = useState(false);
  const [user, setUser] = useState(null);
  const [business, setBusiness] = useState(null);
  const [workspaceRole, setWorkspaceRole] = useState(isDemo ? 'owner' : null);
  const [directory, setDirectory] = useState(() => supabase ? [] : readDemoDirectory());
  const [marketplaceBookings, setMarketplaceBookings] = useState(readMarketplaceBookings);
  const [publicSelected, setPublicSelected] = useState(null);
  const [authReady, setAuthReady] = useState(!supabase);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [authMessage, setAuthMessage] = useState('');
  const [modal, setModal] = useState('');
  const [search, setSearch] = useState('');
  const notify = message => {
    setNotice(message);
    window.setTimeout(() => setNotice(''), 4500);
  };

  useEffect(() => {
    if (!supabase) return undefined;
    let alive = true;
    let authEventReceived = false;
    supabase.auth.getSession().then(({ data: result, error }) => {
      if (error) setAuthMessage(error.message);
      if (alive && !authEventReceived) {
        setUser(result?.session?.user ?? null);
        setWorkspaceRole(null);
        setPage(result?.session?.user ? 'dashboard' : 'explore');
        setAuthReady(true);
      }
    });
    const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => {
      authEventReceived = true;
      setUser(session?.user ?? null);
      setBusiness(null);
      setWorkspaceRole(null);
      setData(emptyData);
      setPage(session?.user ? 'dashboard' : 'explore');
      if (session?.user) setAuthOpen(false);
      setAuthMessage('');
      setAuthReady(true);
    });
    return () => {
      alive = false;
      listener.subscription.unsubscribe();
    };
  }, [isDemo]);

  useEffect(() => {
    if (!supabase) return;
    if (!user) {
      setBusiness(null);
      setData(emptyData);
      return;
    }
    let alive = true;
    const loadWorkspace = async () => {
      setBusy(true);
      try {
        const memberships = await supabase.from('business_memberships').select('business_id,role').order('created_at', { ascending: true }).limit(1);
        if (memberships.error) throw memberships.error;
        const membership = memberships.data?.[0];
        if (!membership) throw new Error('Your account is not assigned to a spa workspace. Ask its owner to send an invitation.');
        const workspaceResult = await supabase.from('businesses').select('*').eq('id', membership.business_id).single();
        if (workspaceResult.error) throw workspaceResult.error;
        const workspace = workspaceResult.data;
        const results = await Promise.all(tableNames.map(name => supabase.from(name).select('*').order('created_at', { ascending: false })));
        const failed = results.find(result => result.error);
        if (failed?.error) throw failed.error;
        if (alive) {
          setBusiness(workspace);
          setWorkspaceRole(membership.role);
          setData(Object.fromEntries(tableNames.map((name, index) => [name, results[index].data || []])));
        }
      } catch (error) {
        if (alive) {
          setWorkspaceRole('unassigned');
          notify(`Unable to load your workspace: ${errorText(error)}`);
        }
      } finally {
        if (alive) setBusy(false);
      }
    };
    loadWorkspace();
    return () => { alive = false; };
  }, [user, isDemo]);

  const isWorkspaceManager = isDemo || ['owner', 'manager'].includes(workspaceRole);
  const canManageAppointments = isWorkspaceManager || workspaceRole === 'receptionist';
  const visiblePages = pages.filter(([id]) => {
    if (isDemo || isWorkspaceManager) return true;
    if (workspaceRole === 'receptionist') return ['dashboard', 'appointments', 'customers'].includes(id);
    if (workspaceRole === 'therapist') return ['dashboard', 'appointments'].includes(id);
    return false;
  });

  useEffect(() => {
    const publicPageAllowed = page === 'explore' || (page === 'partner' && (isDemo || isWorkspaceManager)) || (page === 'mybookings' && isDemo);
    if (user && workspaceRole && !publicPageAllowed && !visiblePages.some(([id]) => id === page)) setPage('dashboard');
  }, [user, workspaceRole, page]);

  useEffect(() => {
    if (!supabase) return;
    let alive = true;
    supabase.from('businesses')
      .select('id,name,area,phone,description,services(id,name,category,duration_minutes,price,active)')
      .eq('is_listed', true)
      .then(({ data: listings, error }) => {
        if (error) {
          if (alive) notify(`Unable to load spa listings: ${errorText(error)}`);
          return;
        }
        if (alive) setDirectory(listings || []);
      });
    return () => { alive = false; };
  }, []);

  useEffect(() => {
    if (!isDemo) return;
    try {
      localStorage.setItem(localKey, JSON.stringify(data));
    } catch (error) {
      notify(`Could not save demo data in this browser: ${errorText(error)}`);
    }
  }, [data, isDemo]);

  useEffect(() => {
    if (!isDemo) return;
    try {
      localStorage.setItem(directoryKey, JSON.stringify(directory.map(spa => ({
        id: spa.id, name: spa.name, area: spa.area, phone: spa.phone,
        description: spa.description, type: spa.services?.[0]?.name || '', price: spa.services?.[0]?.price || 0
      }))));
      localStorage.setItem(marketplaceBookingsKey, JSON.stringify(marketplaceBookings));
    } catch (error) {
      notify(`Could not save marketplace demo data: ${errorText(error)}`);
    }
  }, [directory, marketplaceBookings, isDemo]);

  const authenticate = async (action, form) => {
    setBusy(true);
    setAuthMessage('');
    try {
      const result = action === 'signup'
        ? await supabase.auth.signUp({
          email: form.email,
          password: form.password,
          options: {
            data: { business_name: form.business },
            emailRedirectTo: window.location.origin
          }
        })
        : await supabase.auth.signInWithPassword({ email: form.email, password: form.password });
      if (result.error) throw result.error;
      if (action === 'signup' && !result.data.session) setAuthMessage('Account created. Check your email to confirm it, then sign in.');
    } catch (error) {
      setAuthMessage(errorText(error));
    } finally {
      setBusy(false);
    }
  };

  const createRecord = async (collection, values) => {
    if (isDemo) {
      const record = { id: crypto.randomUUID(), ...values, created_at: new Date().toISOString() };
      setData(current => ({ ...current, [collection]: [record, ...current[collection]] }));
      return;
    }
    if (!business) throw new Error('Your workspace is still loading.');
    const { data: record, error } = await supabase.from(collection).insert({ business_id: business.id, ...values }).select().single();
    if (error) throw error;
    setData(current => ({ ...current, [collection]: [record, ...current[collection]] }));
  };

  const updateRecord = async (collection, id, values) => {
    if (isDemo) {
      setData(current => ({ ...current, [collection]: current[collection].map(row => row.id === id ? { ...row, ...values } : row) }));
      return;
    }
    const { data: record, error } = await supabase.from(collection).update(values).eq('id', id).select().single();
    if (error) throw error;
    setData(current => ({ ...current, [collection]: current[collection].map(row => row.id === id ? record : row) }));
  };

  const removeRecord = async (collection, id) => {
    if (!isDemo) {
      const { error } = await supabase.from(collection).delete().eq('id', id);
      if (error) throw error;
    }
    setData(current => ({ ...current, [collection]: current[collection].filter(row => row.id !== id) }));
  };

  const saveForm = async event => {
    event.preventDefault();
    const form = event.currentTarget;
    const formData = new FormData(form);
    const values = Object.fromEntries(formData.entries());
    const kind = modal;
    try {
      if (kind === 'appointment') {
        values.staff_id ||= null;
        values.reminder_at ||= null;
        values.status = 'Pending';
      } else if (kind === 'service') {
        values.duration_minutes = Number(values.duration_minutes);
        values.price = Number(values.price);
        values.active = true;
      } else if (kind === 'payment') {
        values.appointment_id ||= null;
        values.amount = Number(values.amount);
        values.paid_at = new Date().toISOString();
        values.status = 'Paid';
      } else if (kind === 'staff') {
        values.active = true;
      }
      if (kind === 'appointment' && values.reminder_at) values.reminder_at = new Date(values.reminder_at).toISOString();
      const collection = { appointment: 'appointments', customer: 'customers', staff: 'staff', service: 'services', payment: 'payments' }[kind];
      await createRecord(collection, values);
      setModal('');
      notify(`${kind[0].toUpperCase()}${kind.slice(1)} saved.`);
    } catch (error) {
      notify(`Could not save: ${errorText(error)}`);
    }
  };

  const submitPublicBooking = async event => {
    event.preventDefault();
    const values = Object.fromEntries(new FormData(event.currentTarget).entries());
    try {
      if (isDemo) {
        const service = publicSelected.service;
        const spa = publicSelected.spa;
        setMarketplaceBookings(current => [{
          id: crypto.randomUUID(), spa: spa.name, customer: values.customer_name, phone: values.phone,
          date: values.appointment_date, time: values.appointment_time, service: service.name,
          amount: service.price, notes: values.notes, status: 'Pending', created_at: new Date().toISOString()
        }, ...current]);
      } else {
        const { error } = await supabase.functions.invoke('public-booking-request', {
          body: {
            business_id: publicSelected.spa.id,
            service_id: publicSelected.service.id,
            customer_name: values.customer_name,
            phone: values.phone,
            appointment_date: values.appointment_date,
            appointment_time: values.appointment_time,
            notes: values.notes || null,
            turnstile_token: values.turnstile_token
          }
        });
        if (error) throw error;
      }
      setPublicSelected(null);
      notify('Booking request sent. The spa will contact you to confirm.');
      return true;
    } catch (error) {
      notify(`Could not submit your booking request: ${errorText(error)}`);
      return false;
    }
  };

  const savePublicListing = async event => {
    event.preventDefault();
    const values = Object.fromEntries(new FormData(event.currentTarget).entries());
    try {
      if (isDemo) {
        const spa = {
          id: crypto.randomUUID(), ...values,
          services: [{ id: crypto.randomUUID(), name: values.service, category: values.service, duration_minutes: 60, price: Number(values.price), active: true }]
        };
        setDirectory(current => [spa, ...current]);
      } else {
        if (!business) throw new Error('Your workspace is still loading.');
        const updated = await supabase.from('businesses').update({
          name: values.name,
          area: values.area,
          phone: values.phone,
          description: values.description || null,
          is_listed: values.is_listed === 'on'
        }).eq('id', business.id).select().single();
        if (updated.error) throw updated.error;
        setBusiness(updated.data);
        setDirectory(current => current.filter(item => item.id !== business.id));
        if (updated.data.is_listed) {
          const { data: services, error } = await supabase.from('services').select('id,name,category,duration_minutes,price,active').eq('business_id', business.id).eq('active', true);
          if (error) throw error;
          setDirectory(current => [{ ...updated.data, services }, ...current]);
        }
      }
      notify('Spa listing saved.');
    } catch (error) {
      notify(`Could not save the listing: ${errorText(error)}`);
    }
  };

  const remove = async (collection, id) => {
    if (!window.confirm('Delete this record? This cannot be undone.')) return;
    try {
      await removeRecord(collection, id);
      notify('Record deleted.');
    } catch (error) {
      notify(`Could not delete: ${errorText(error)}`);
    }
  };

  const updateStatus = async (collection, row, status) => {
    try {
      await updateRecord(collection, row.id, { status });
    } catch (error) {
      notify(`Could not update status: ${errorText(error)}`);
    }
  };

  const inviteStaff = async event => {
    event.preventDefault();
    const form = event.currentTarget;
    const values = Object.fromEntries(new FormData(form).entries());
    try {
      const { error } = await supabase.functions.invoke('invite-staff', {
        body: {
          business_id: business.id,
          email: values.email,
          role: values.role,
          staff_id: values.staff_id || null
        }
      });
      if (error) throw error;
      form.reset();
      notify(`Invitation sent to ${values.email}.`);
    } catch (error) {
      notify(`Could not invite staff: ${errorText(error)}`);
    }
  };

  const refreshPayments = async () => {
    const { data: payments, error } = await supabase.from('payments').select('*').order('created_at', { ascending: false });
    if (error) throw error;
    setData(current => ({ ...current, payments: payments || [] }));
  };

  const appointments = useMemo(() => data.appointments.map(item => ({
    ...item,
    customer_name: fieldLabel(item.customer_id, data.customers),
    service_name: fieldLabel(item.service_id, data.services),
    staff_name: fieldLabel(item.staff_id, data.staff)
  })), [data]);
  const paidTotal = data.payments.filter(item => item.status === 'Paid').reduce((sum, item) => sum + Number(item.amount || 0), 0);
  const todayAppointments = appointments.filter(item => item.appointment_date === dateToday());
  const upcoming = appointments.filter(item => item.appointment_date >= dateToday() && !['Cancelled', 'Completed'].includes(item.status)).sort((a, b) => `${a.appointment_date} ${a.appointment_time}`.localeCompare(`${b.appointment_date} ${b.appointment_time}`));
  const thisMonthPayments = data.payments.filter(item => item.status === 'Paid' && localDate(item.paid_at).slice(0, 7) === dateToday().slice(0, 7));
  const monthlyRevenue = thisMonthPayments.reduce((sum, item) => sum + Number(item.amount || 0), 0);
  const dailyPayments = data.payments.filter(item => item.status === 'Paid' && localDate(item.paid_at) === dateToday());
  const dailyRevenue = dailyPayments.reduce((sum, item) => sum + Number(item.amount || 0), 0);
  const reminders = upcoming.filter(item => item.reminder_at && new Date(item.reminder_at) <= new Date(Date.now() + 24 * 60 * 60 * 1000));
  const filteredAppointments = appointments.filter(item => `${item.customer_name} ${item.service_name} ${item.status}`.toLowerCase().includes(search.toLowerCase()));

  if (needsConfiguration) return <ConfigurationRequired />;
  if (!authReady) return <main className="auth-wrap"><p>Loading secure sign-in…</p></main>;
  if (!isDemo && user && workspaceRole === 'unassigned') return <main className="auth-wrap"><section className="auth-card"><div className="logo">SC</div><span className="eyebrow">WORKSPACE ACCESS</span><h1>No workspace assigned</h1><p>Ask a spa owner to invite this email address. After accepting the invitation, sign in again.</p><button className="primary full" onClick={async () => { const { error } = await supabase.auth.signOut(); if (error) notify(`Could not sign out: ${errorText(error)}`); }}>Sign out</button></section></main>;
  if (!isDemo && user && (!workspaceRole || busy)) return <main className="auth-wrap"><p>Loading your secure workspace…</p></main>;
  if (!isDemo && !user && authOpen) return <AuthGate onAuthenticate={authenticate} onCancel={() => setAuthOpen(false)} busy={busy} message={authMessage} />;
  if (!isDemo && !user) return <PublicMarketplace
    page={page}
    directory={directory}
    notice={notice}
    onDismissNotice={() => setNotice('')}
    onPageChange={setPage}
    onManage={() => setAuthOpen(true)}
    onBook={(spa, service) => setPublicSelected({ spa, service })}
    selected={publicSelected}
    onCloseBooking={() => setPublicSelected(null)}
    onSubmitBooking={submitPublicBooking}
  />;

  return <div className="app">
    <header>
      <a className="brand" href="#" onClick={event => { event.preventDefault(); setPage('dashboard'); }}>
        <div className="logo">SC</div><div><b>SPA CONNECT</b><small>Wellness, made simple.</small></div>
      </a>
      <nav>{visiblePages.map(([id, label]) => <button key={id} className={page === id ? 'active' : ''} onClick={() => setPage(id)}>{label}</button>)}
        <button className={`public-nav ${page === 'explore' ? 'active' : ''}`} onClick={() => setPage('explore')}>Explore spas</button>
        {(isDemo || isWorkspaceManager) && <button className={`public-nav ${page === 'partner' ? 'active' : ''}`} onClick={() => setPage('partner')}>Spa listing</button>}
        {isDemo && <button className={`public-nav ${page === 'mybookings' ? 'active' : ''}`} onClick={() => setPage('mybookings')}>My requests</button>}
      </nav>
      {isDemo ? <span className="mode-pill">Demo workspace</span> : <button className="sign-out" onClick={async () => { const { error } = await supabase.auth.signOut(); if (error) notify(`Could not sign out: ${errorText(error)}`); }}><LogOut size={15} /> Sign out</button>}
    </header>
    <main>
      {notice && <div className="notice">{notice}<button aria-label="Dismiss" onClick={() => setNotice('')}><X size={16} /></button></div>}
      {isDemo && <div className="demo-banner"><ShieldCheck size={17} /><span><b>Demo mode.</b> Sample data is stored only in this browser. Connect Supabase to enable private accounts and cloud sync.</span></div>}
      {busy && !isDemo && <p className="muted">Loading workspace…</p>}

      {page === 'dashboard' && <>
        <div className="welcome"><div><span className="eyebrow"><Sparkles size={14} /> YOUR WORKSPACE</span><h1>{business?.name || (isDemo ? 'Your spa, at a glance' : 'Welcome to SPA CONNECT')}</h1><p>Manage your day, your team and every guest appointment.</p></div>{canManageAppointments && <button className="primary" onClick={() => setModal('appointment')}><Plus size={16} /> New appointment</button>}</div>
        <div className={`stats ${isWorkspaceManager ? 'four' : ''}`}>
          <Metric icon={<CalendarDays />} label="Today's appointments" value={todayAppointments.length} />
          {workspaceRole !== 'therapist' && <Metric icon={<Users />} label="Total customers" value={data.customers.length} />}
          {isWorkspaceManager && <Metric icon={<CreditCard />} label="Today's revenue" value={currency(dailyRevenue)} />}
          {workspaceRole !== 'therapist' && <Metric icon={<Scissors />} label="Active services" value={data.services.filter(item => item.active !== false).length} />}
        </div>
        <div className="dashboard-grid"><section className="panel"><div className="panel-heading"><div><span className="eyebrow">YOUR SCHEDULE</span><h2>Upcoming appointments</h2></div><button className="text-button" onClick={() => setPage('appointments')}>View all</button></div>
          {upcoming.length ? upcoming.slice(0, 5).map(item => <AppointmentRow key={item.id} item={item} />) : <Empty message="No upcoming appointments. Add your first booking to get started." />}
        </section>{workspaceRole !== 'therapist' && <aside className="panel reminder-panel"><div className="panel-heading"><div><span className="eyebrow">STAY IN TOUCH</span><h2>Booking reminders</h2></div><Clock3 /></div>
          {reminders.length ? reminders.map(item => <div className="reminder" key={item.id}><b>{item.customer_name}</b><span>{item.service_name} · {item.appointment_date} at {item.appointment_time}</span><small>Reminder due {new Date(item.reminder_at).toLocaleString()}</small></div>) : <Empty message="No reminders due in the next 24 hours. Add a reminder when creating an appointment." />}
          <p className="muted reminder-note">Email reminders are sent automatically when their reminder time arrives, once the scheduled delivery function is configured.</p>
        </aside>}</div>
      </>}

      {page === 'appointments' && <PageHeading eyebrow="BOOKING MANAGEMENT" title="Appointments" action={canManageAppointments ? 'New appointment' : undefined} onAction={() => setModal('appointment')}><div className="search"><Search size={17} /><input placeholder="Search customer, service or status" value={search} onChange={event => setSearch(event.target.value)} /></div>
        {filteredAppointments.length ? <div className="table-wrap"><table><thead><tr><th>Guest</th><th>Service</th><th>Date & time</th><th>Therapist</th><th>Status</th>{isWorkspaceManager && <th>Payment</th>}{canManageAppointments && <th></th>}</tr></thead><tbody>{filteredAppointments.map(item => <tr key={item.id}><td><b>{item.customer_name}</b></td><td>{item.service_name}</td><td>{item.appointment_date} · {item.appointment_time}</td><td>{item.staff_name}</td><td>{workspaceRole === 'therapist' || canManageAppointments ? <select className="status-select" value={item.status} onChange={event => updateStatus('appointments', item, event.target.value)}>{['Pending', 'Confirmed', 'Completed', 'Cancelled'].map(status => <option key={status}>{status}</option>)}</select> : <span className={`status ${item.status.toLowerCase()}`}>{item.status}</span>}</td>{isWorkspaceManager && <td>{supabase && import.meta.env.VITE_RAZORPAY_KEY_ID && <RazorpayCheckoutButton appointment={item} existingPayment={data.payments.find(payment => payment.appointment_id === item.id && payment.status === 'Paid')} onNotify={notify} onPaid={refreshPayments} />}</td>}{canManageAppointments && <td><button className="icon-button" aria-label="Delete appointment" onClick={() => remove('appointments', item.id)}><X size={15} /></button></td>}</tr>)}</tbody></table></div> : <Empty message="No appointments yet. Create one to build your schedule." />}
        {workspaceRole !== 'therapist' && <section className="panel request-panel"><div className="panel-heading"><div><span className="eyebrow">PUBLIC DIRECTORY</span><h2>Incoming booking requests</h2></div></div>
          {data.booking_requests.length ? data.booking_requests.map(item => <div className="admin-row" key={item.id}><div><b>{item.customer_name} · {fieldLabel(item.service_id, data.services)}</b><small>{item.appointment_date} at {item.appointment_time} · {item.phone}</small></div><select className="status-select" value={item.status} onChange={event => updateStatus('booking_requests', item, event.target.value)}>{['Pending', 'Confirmed', 'Declined', 'Cancelled'].map(status => <option key={status}>{status}</option>)}</select></div>) : <Empty message="Requests from your public spa listing will appear here." />}
        </section>}
      </PageHeading>}

      {page === 'customers' && <PageHeading eyebrow="GUEST RELATIONSHIPS" title="Customers" action="Add customer" onAction={() => setModal('customer')}>
        <div className="entity-grid">{data.customers.map(item => <article className="entity-card" key={item.id}><div className="avatar">{item.name?.[0]?.toUpperCase() || '?'}</div><div className="entity-details"><b>{item.name}</b><span>{item.phone}</span><small>{item.email || 'No email provided'}</small></div><button className="icon-button" aria-label={`Delete ${item.name}`} onClick={() => remove('customers', item.id)}><X size={15} /></button></article>)}</div>
        {!data.customers.length && <Empty message="Keep guest contact details and notes in one place." />}
      </PageHeading>}

      {page === 'staff' && <PageHeading eyebrow="YOUR TEAM" title="Staff & therapists" action={isWorkspaceManager ? 'Add team member' : undefined} onAction={() => setModal('staff')}>
        <div className="entity-grid">{data.staff.map(item => <article className="entity-card" key={item.id}><div className="avatar"><Users size={17} /></div><div className="entity-details"><b>{item.name}</b><span>{item.role}</span><small>{item.phone || item.email || 'Contact not added'}</small></div>{isWorkspaceManager && <button className="icon-button" aria-label={`Delete ${item.name}`} onClick={() => remove('staff', item.id)}><X size={15} /></button>}</article>)}</div>
        {!data.staff.length && <Empty message="Add therapists and staff to assign them to appointments." />}
        {isWorkspaceManager && supabase && <InviteStaffForm staff={data.staff} onSubmit={inviteStaff} />}
      </PageHeading>}

      {page === 'services' && <PageHeading eyebrow="TREATMENT MENU" title="Services & pricing" action="Add service" onAction={() => setModal('service')}>
        <div className="service-grid">{data.services.map(item => <article className="panel service-card" key={item.id}><div className="service-icon"><Sparkles /></div><div className="service-info"><b>{item.name}</b><span>{item.category} · {item.duration_minutes} min</span></div><strong>{currency(item.price)}</strong><button className="icon-button" aria-label={`Delete ${item.name}`} onClick={() => remove('services', item.id)}><X size={15} /></button></article>)}</div>
        {!data.services.length && <Empty message="Add your treatments and pricing to use them in bookings." />}
      </PageHeading>}

      {page === 'payments' && <PageHeading eyebrow="REVENUE" title="Payment records" action="Record payment" onAction={() => setModal('payment')}>
        <div className="stats"><Metric icon={<CreditCard />} label="Recorded revenue" value={currency(paidTotal)} /><Metric icon={<Check />} label="Payments received" value={data.payments.filter(item => item.status === 'Paid').length} /></div>
        <div className="table-wrap"><table><thead><tr><th>Customer</th><th>Amount</th><th>Method</th><th>Status</th><th>Date</th><th></th></tr></thead><tbody>{data.payments.map(item => <tr key={item.id}><td>{fieldLabel(item.customer_id, data.customers)}</td><td><b>{currency(item.amount)}</b></td><td>{item.method}</td><td><span className="paid-tag">{item.status}</span></td><td>{localDate(item.paid_at)}</td><td><button className="icon-button" aria-label="Delete payment" onClick={() => remove('payments', item.id)}><X size={15} /></button></td></tr>)}</tbody></table></div>
        {!data.payments.length && <Empty message="Record payments received in person or through your own payment provider." />}
        <p className="muted">SPA CONNECT records payments; it does not process or store card details.</p>
      </PageHeading>}

      {page === 'reports' && <PageHeading eyebrow="BUSINESS INSIGHTS" title="Daily & monthly reports">
        <div className="stats four"><Metric icon={<CreditCard />} label="Today's revenue" value={currency(dailyRevenue)} /><Metric icon={<CalendarDays />} label="Today's bookings" value={todayAppointments.length} /><Metric icon={<CreditCard />} label="This month's revenue" value={currency(monthlyRevenue)} /><Metric icon={<CalendarDays />} label="This month's bookings" value={appointments.filter(item => item.appointment_date?.slice(0, 7) === dateToday().slice(0, 7)).length} /></div>
        <section className="panel"><div className="panel-heading"><div><span className="eyebrow">CURRENT MONTH</span><h2>Payments received</h2></div><b className="report-total">{currency(monthlyRevenue)}</b></div>
          {thisMonthPayments.length ? thisMonthPayments.map(item => <div className="admin-row" key={item.id}><div><b>{fieldLabel(item.customer_id, data.customers)}</b><small>{localDate(item.paid_at)} · {item.method}</small></div><strong>{currency(item.amount)}</strong></div>) : <Empty message="Paid records will appear in this monthly report." />}
        </section>
      </PageHeading>}

      {page === 'explore' && <DirectoryPage directory={directory} onBook={(spa, service) => setPublicSelected({ spa, service })} />}
      {page === 'partner' && <ListingPage isDemo={isDemo} business={business} services={data.services} onSubmit={savePublicListing} onManage={() => setAuthOpen(true)} />}
      {page === 'mybookings' && <PageHeading eyebrow="YOUR APPOINTMENT REQUESTS" title="My booking requests">
        {marketplaceBookings.length ? <div className="booking-list">{marketplaceBookings.map(item => <div className="booking" key={item.id}><div className="booking-icon"><CalendarDays /></div><div className="booking-info"><b>{item.spa}</b><span>{item.customer} · {item.service}</span><small>{item.date} at {item.time} · {item.phone}</small></div><span className={`status ${item.status.toLowerCase()}`}>{item.status}</span></div>)}</div> : <Empty message="Your spa booking requests will appear here." />}
      </PageHeading>}
    </main>
    <footer><div className="brand"><div className="logo">SC</div><b>SPA CONNECT</b></div><span>© 2026 SPA CONNECT · Salon management</span><span>{isDemo ? 'Demo data stays in this browser.' : `Signed in as ${user.email}`}</span></footer>
    {modal && <RecordModal kind={modal} data={data} onClose={() => setModal('')} onSubmit={saveForm} />}
    {publicSelected && <PublicBookingModal spa={publicSelected.spa} service={publicSelected.service} onClose={() => setPublicSelected(null)} onSubmit={submitPublicBooking} />}
  </div>;
}

function Metric({ icon, label, value }) {
  return <div className="stat-card"><span className="stat-icon">{icon}</span><small>{label}</small><strong>{value}</strong></div>;
}

function ConfigurationRequired() {
  return <main className="auth-wrap"><section className="auth-card"><div className="logo">SC</div><span className="eyebrow">PRODUCTION SETUP</span><h1>Connect your Supabase project</h1><p>SPA CONNECT is built, but this deployment has no Supabase connection configured. Add your project URL and public anon/publishable key to Netlify environment variables, then redeploy.</p><p className="setup-note">Run <code>schema.sql</code> in the Supabase SQL Editor before registering your first account. Never add a service-role key to this app.</p></section></main>;
}

function PublicMarketplace({ page, directory, notice, onDismissNotice, onPageChange, onManage, onBook, selected, onCloseBooking, onSubmitBooking }) {
  return <div className="app public-app">
    <header><a className="brand" href="#" onClick={event => { event.preventDefault(); onPageChange('explore'); }}><div className="logo">SC</div><div><b>SPA CONNECT</b><small>Wellness, made simple.</small></div></a>
      <nav><button className={page === 'explore' ? 'active' : ''} onClick={() => onPageChange('explore')}>Explore spas</button><button className={page === 'partner' ? 'active' : ''} onClick={() => onPageChange('partner')}>For spa partners</button></nav>
      <button className="primary" onClick={onManage}>Spa manager sign in</button>
    </header>
    <main>
      {notice && <div className="notice">{notice}<button aria-label="Dismiss" onClick={onDismissNotice}><X size={16} /></button></div>}
      {page === 'partner' ? <ListingPage isDemo={false} business={null} services={[]} onManage={onManage} /> : <DirectoryPage directory={directory} onBook={onBook} />}
    </main>
    <footer><div className="brand"><div className="logo">SC</div><b>SPA CONNECT</b></div><span>© 2026 SPA CONNECT · Bengaluru</span><span>Appointment requests are confirmed directly by each spa.</span></footer>
    {selected && <PublicBookingModal spa={selected.spa} service={selected.service} onClose={onCloseBooking} onSubmit={onSubmitBooking} />}
  </div>;
}

function DirectoryPage({ directory, onBook }) {
  const [search, setSearch] = useState('');
  const listings = directory.filter(spa => `${spa.name} ${spa.area || ''} ${spa.services?.map(service => service.name).join(' ') || ''}`.toLowerCase().includes(search.toLowerCase()));
  return <>
    <section className="hero directory-hero"><div><span className="eyebrow"><Sparkles size={15} /> YOUR WELLNESS DESTINATION</span><h1>Make time for<br /><em>feeling better.</em></h1><p>Discover spas, compare services and request an appointment in your city.</p><div className="search"><Search size={19} /><input aria-label="Search spa listings" placeholder="Search spa, area or treatment…" value={search} onChange={event => setSearch(event.target.value)} /></div></div><div className="hero-art"><div className="sun" /><div className="plant">✦</div><div className="art-card">BREATHE IN<br /><strong>RELAX</strong><br />BREATHE OUT</div></div></section>
    <div className="section-head"><div><span className="eyebrow">HANDPICKED FOR YOU</span><h1>Explore spas</h1></div><span className="muted">{listings.length} locations</span></div>
    {listings.length ? <div className="cards">{listings.map(spa => {
      const service = spa.services?.find(item => item.active !== false);
      return <article className="spa-card" key={spa.id}><div className="spa-image"><span>SPA EXPERIENCE</span><b>✧</b></div><div className="card-body"><div className="card-title"><h3>{spa.name}</h3></div><p className="muted"><MapPin size={14} /> {spa.area || 'Bengaluru'}</p><p>{spa.description || service?.name || 'Wellness services for you.'}</p><div className="card-foot"><div><small>Starting from</small><strong>{service ? currency(service.price) : 'Contact spa'}</strong></div>{service && <button className="primary" onClick={() => onBook(spa, service)}>Book now</button>}</div></div></article>;
    })}</div> : <Empty message="No spa listings match your search yet." />}
  </>;
}

function ListingPage({ isDemo, business, services, onSubmit, onManage }) {
  if (!isDemo && !business) return <section className="partner-hero"><span className="eyebrow">GROW WITH SPA CONNECT</span><h1>Bring your spa to more guests.</h1><p>Create your workspace, add your services and publish your spa listing when you're ready.</p><button className="primary" onClick={onManage}>Sign in or create a workspace</button></section>;
  return <><div className="section-head"><div><span className="eyebrow">GROW WITH SPA CONNECT</span><h1>{isDemo ? 'List your spa' : 'Your public spa listing'}</h1><p className="muted">{isDemo ? 'Add a local demo listing; demo data stays in this browser.' : 'Your active services and prices appear in the public spa directory.'}</p></div></div>
    {!isDemo && <div className="listing-status"><span className={`status ${business.is_listed ? 'confirmed' : 'pending'}`}>{business.is_listed ? 'Published' : 'Not published'}</span><span className="muted">{services.filter(item => item.active !== false).length} active services</span></div>}
    <form className="panel form-grid listing-form" onSubmit={onSubmit}>
      <label>Spa name<input name="name" required defaultValue={business?.name || ''} /></label>
      <label>Area / address<input name="area" required defaultValue={business?.area || ''} /></label>
      {isDemo ? <><label>Main service<input name="service" required /></label><label>Starting price (₹)<input name="price" type="number" min="0" required /></label></> : <label className="listing-toggle"><input name="is_listed" type="checkbox" defaultChecked={business?.is_listed} /> Publish this listing in Explore</label>}
      <label>Contact phone<input name="phone" type="tel" required defaultValue={business?.phone || ''} /></label>
      <label>Description<input name="description" defaultValue={business?.description || ''} /></label>
      <button className="primary" type="submit"><Plus size={16} />{isDemo ? 'Add spa listing' : 'Save listing'}</button>
    </form>
  </>;
}

function PublicBookingModal({ spa, service, onClose, onSubmit }) {
  const requiresCaptcha = Boolean(supabase);
  const siteKey = import.meta.env.VITE_TURNSTILE_SITE_KEY;
  const [captchaToken, setCaptchaToken] = useState('');
  const [captchaError, setCaptchaError] = useState('');
  const [captchaAttempt, setCaptchaAttempt] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const handleSubmit = async event => {
    setSubmitting(true);
    try {
      const succeeded = await onSubmit(event);
      if (!succeeded && requiresCaptcha) {
        setCaptchaToken('');
        setCaptchaError('');
        setCaptchaAttempt(current => current + 1);
      }
    } finally {
      setSubmitting(false);
    }
  };
  return <div className="overlay" onClick={onClose}><section className="modal" role="dialog" aria-modal="true" aria-labelledby="public-booking-title" onClick={event => event.stopPropagation()}>
    <button className="close" aria-label="Close" onClick={onClose}><X /></button><span className="eyebrow">REQUEST AN APPOINTMENT</span><h2 id="public-booking-title">{spa.name}</h2><p className="muted"><MapPin size={14} /> {spa.area || 'Bengaluru'} · {service.name}</p>
    <form className="stack" onSubmit={event => { event.preventDefault(); handleSubmit(event); }}><Field label="Your name" name="customer_name" required /><Field label="Phone number" name="phone" type="tel" required /><Field label="Date" name="appointment_date" type="date" min={dateToday()} required /><Field label="Time" name="appointment_time" type="time" required /><Field label="Notes (optional)" name="notes" />
      {requiresCaptcha && siteKey && <><input type="hidden" name="turnstile_token" value={captchaToken} /><TurnstileWidget key={captchaAttempt} siteKey={siteKey} onVerify={setCaptchaToken} onError={setCaptchaError} /></>}
      {requiresCaptcha && (!siteKey || captchaError) && <p className="form-hint" role="alert">{captchaError || 'Online booking is not configured yet. Please contact the spa directly.'}</p>}
      <div className="total"><span>Estimated service price</span><b>{currency(service.price)}</b></div><p className="muted public-booking-note">Your contact details are shared only with this spa so they can respond to your request.</p><button className="primary full" type="submit" disabled={submitting || (requiresCaptcha && (!siteKey || !captchaToken))}>{submitting ? 'Sending…' : 'Submit booking request'}</button>
    </form>
  </section></div>;
}

function InviteStaffForm({ staff, onSubmit }) {
  const [role, setRole] = useState('receptionist');
  const [submitting, setSubmitting] = useState(false);
  const availableStaff = staff.filter(member => !member.user_id && member.active !== false);
  const submit = async event => {
    setSubmitting(true);
    try {
      await onSubmit(event);
    } finally {
      setSubmitting(false);
    }
  };
  return <section className="panel invite-panel">
    <div className="panel-heading"><div><span className="eyebrow">TEAM ACCESS</span><h2>Invite a team member</h2></div></div>
    <p className="muted">They will receive a secure sign-in invitation. Access is enforced by workspace role policies.</p>
    <form className="invite-form" onSubmit={submit}>
      <label>Email address<input name="email" type="email" autoComplete="email" required placeholder="teammate@example.com" /></label>
      <label>Workspace role<select name="role" value={role} onChange={event => setRole(event.target.value)}><option value="manager">Manager</option><option value="receptionist">Receptionist</option><option value="therapist">Therapist</option></select></label>
      {role === 'therapist' && <label>Link staff record<select name="staff_id" required><option value="">Select a staff record…</option>{availableStaff.map(member => <option key={member.id} value={member.id}>{member.name}</option>)}</select>{!availableStaff.length && <small className="form-hint">Create an unlinked staff record first.</small>}</label>}
      <button className="primary" type="submit" disabled={submitting || (role === 'therapist' && !availableStaff.length)}>{submitting ? 'Sending…' : 'Send invitation'}</button>
    </form>
  </section>;
}

function RazorpayCheckoutButton({ appointment, existingPayment, onNotify, onPaid }) {
  const [busy, setBusy] = useState(false);
  if (existingPayment) return <span className="paid-tag">Paid online</span>;
  const startCheckout = async () => {
    setBusy(true);
    try {
      await loadRazorpayCheckout();
      const { data, error } = await supabase.functions.invoke('create-razorpay-order', {
        body: { appointment_id: appointment.id }
      });
      if (error) throw error;
      if (!data?.order_id || !data?.amount) throw new Error(data?.error || 'Payment order could not be created.');
      const checkout = new window.Razorpay({
        key: import.meta.env.VITE_RAZORPAY_KEY_ID,
        order_id: data.order_id,
        amount: data.amount,
        currency: data.currency || 'INR',
        name: 'SPA CONNECT',
        description: appointment.service_name || 'Spa appointment',
        notes: { appointment_id: appointment.id },
        theme: { color: '#17483c' },
        handler: () => {
          setBusy(false);
          onNotify('Payment submitted. Waiting for the verified gateway confirmation.');
          window.setTimeout(() => onPaid().catch(error => onNotify(`Payment was received but records could not refresh: ${errorText(error)}`)), 3000);
        },
        modal: { ondismiss: () => setBusy(false) }
      });
      checkout.on('payment.failed', () => {
        setBusy(false);
        onNotify('Payment was not completed. You can try again.');
      });
      checkout.open();
    } catch (error) {
      setBusy(false);
      onNotify(`Could not start online payment: ${errorText(error)}`);
    }
  };
  return <button type="button" className="secondary pay-online" disabled={busy} onClick={startCheckout}>{busy ? 'Loading…' : 'Pay online'}</button>;
}

function loadRazorpayCheckout() {
  if (window.Razorpay) return Promise.resolve();
  return new Promise((resolve, reject) => {
    let script = document.querySelector('script[data-spa-connect-razorpay]');
    const loaded = () => window.Razorpay ? resolve() : reject(new Error('Razorpay Checkout failed to initialize.'));
    if (script) {
      script.addEventListener('load', loaded, { once: true });
      script.addEventListener('error', () => reject(new Error('Razorpay Checkout could not load.')), { once: true });
      return;
    }
    script = document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.async = true;
    script.dataset.spaConnectRazorpay = 'true';
    script.addEventListener('load', loaded, { once: true });
    script.addEventListener('error', () => reject(new Error('Razorpay Checkout could not load.')), { once: true });
    document.head.appendChild(script);
  });
}

function TurnstileWidget({ siteKey, onVerify, onError }) {
  const container = useRef(null);
  const widgetId = useRef(null);
  const callbacks = useRef({ onVerify, onError });
  callbacks.current = { onVerify, onError };

  useEffect(() => {
    let active = true;
    const renderWidget = () => {
      if (!active || !container.current || !window.turnstile || widgetId.current !== null) return;
      try {
        widgetId.current = window.turnstile.render(container.current, {
          sitekey: siteKey,
          action: 'public-booking',
          callback: token => callbacks.current.onVerify(token),
          'expired-callback': () => callbacks.current.onVerify(''),
          'error-callback': () => {
            callbacks.current.onVerify('');
            callbacks.current.onError('CAPTCHA could not load. Refresh and try again.');
          }
        });
      } catch {
        callbacks.current.onError('CAPTCHA could not load. Refresh and try again.');
      }
    };
    let script = document.querySelector('script[data-spa-connect-turnstile]');
    if (!script) {
      script = document.createElement('script');
      script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
      script.async = true;
      script.defer = true;
      script.dataset.spaConnectTurnstile = 'true';
      script.addEventListener('load', renderWidget);
      script.addEventListener('error', () => callbacks.current.onError('CAPTCHA could not load. Refresh and try again.'), { once: true });
      document.head.appendChild(script);
    } else {
      script.addEventListener('load', renderWidget);
    }
    renderWidget();
    return () => {
      active = false;
      script?.removeEventListener('load', renderWidget);
      if (widgetId.current !== null && window.turnstile) window.turnstile.remove(widgetId.current);
      widgetId.current = null;
    };
  }, [siteKey]);

  return <div ref={container} aria-label="Spam protection" />;
}

function Empty({ message }) {
  return <div className="empty"><span>{message}</span></div>;
}

function PageHeading({ eyebrow, title, action, onAction, children }) {
  return <><div className="section-head"><div><span className="eyebrow">{eyebrow}</span><h1>{title}</h1></div>{action && <button className="primary" onClick={onAction}><Plus size={16} />{action}</button>}</div>{children}</>;
}

function AppointmentRow({ item }) {
  return <div className="appointment-row"><div className="time-chip"><b>{item.appointment_time}</b><small>{item.appointment_date}</small></div><div className="appointment-copy"><b>{item.customer_name}</b><span>{item.service_name} · {item.staff_name}</span></div><span className={`status ${item.status.toLowerCase()}`}>{item.status}</span></div>;
}

function RecordModal({ kind, data, onClose, onSubmit }) {
  const titles = { appointment: 'New appointment', customer: 'Add customer', staff: 'Add team member', service: 'Add service', payment: 'Record payment' };
  return <div className="overlay" onClick={onClose}><section className="modal" role="dialog" aria-modal="true" aria-labelledby="modal-title" onClick={event => event.stopPropagation()}>
    <button className="close" aria-label="Close" onClick={onClose}><X /></button><span className="eyebrow">SPA CONNECT WORKSPACE</span><h2 id="modal-title">{titles[kind]}</h2>
    <form className="stack" onSubmit={onSubmit}>
      {kind === 'customer' && <><Field label="Full name" name="name" required /><Field label="Phone" name="phone" type="tel" required /><Field label="Email" name="email" type="email" /><Field label="Notes" name="notes" /></>}
      {kind === 'staff' && <><Field label="Full name" name="name" required /><Field label="Role" name="role" placeholder="Therapist, stylist, receptionist…" required /><Field label="Phone" name="phone" type="tel" /><Field label="Email" name="email" type="email" /></>}
      {kind === 'service' && <><Field label="Service name" name="name" required /><Field label="Category" name="category" placeholder="Massage, hair, nails…" required /><Field label="Duration (minutes)" name="duration_minutes" type="number" min="1" required /><Field label="Price (₹)" name="price" type="number" min="0" step="1" required /></>}
      {kind === 'appointment' && <>
        <SelectField label="Customer" name="customer_id" options={data.customers.map(item => [item.id, item.name])} required />
        <SelectField label="Service" name="service_id" options={data.services.filter(item => item.active !== false).map(item => [item.id, `${item.name} · ${currency(item.price)}`])} required />
        <SelectField label="Therapist / staff" name="staff_id" options={data.staff.filter(item => item.active !== false).map(item => [item.id, item.name])} />
        <Field label="Date" name="appointment_date" type="date" min={dateToday()} required />
        <Field label="Time" name="appointment_time" type="time" required />
        <Field label="Reminder time (optional)" name="reminder_at" type="datetime-local" />
        <Field label="Notes" name="notes" />
        {(!data.customers.length || !data.services.length) && <small className="form-hint">Add at least one customer and service before booking.</small>}
      </>}
      {kind === 'payment' && <>
        <SelectField label="Customer" name="customer_id" options={data.customers.map(item => [item.id, item.name])} required />
        <SelectField label="Appointment (optional)" name="appointment_id" options={data.appointments.map(item => [item.id, `${item.appointment_date} · ${fieldLabel(item.customer_id, data.customers)}`])} />
        <Field label="Amount (₹)" name="amount" type="number" min="1" step="1" required />
        <SelectField label="Payment method" name="method" options={['Cash', 'UPI', 'Card', 'Bank transfer', 'Other'].map(value => [value, value])} required />
      </>}
      <div className="modal-actions"><button className="secondary" type="button" onClick={onClose}>Cancel</button><button className="primary" type="submit" disabled={(kind === 'appointment' && (!data.customers.length || !data.services.length)) || (kind === 'payment' && !data.customers.length)}>Save {kind}</button></div>
    </form>
  </section></div>;
}

function Field({ label, name, type = 'text', required, min, step, placeholder }) {
  return <label>{label}<input name={name} type={type} required={required} min={min} step={step} placeholder={placeholder} /></label>;
}

function SelectField({ label, name, options, required }) {
  return <label>{label}<select name={name} required={required}><option value="">Select…</option>{options.map(([value, text]) => <option key={value} value={value}>{text}</option>)}</select></label>;
}
