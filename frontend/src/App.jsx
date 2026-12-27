import React, { useEffect, useMemo, useRef, useState } from 'react'
import { QRCodeSVG } from 'qrcode.react'
import {
  Camera, Check, ChevronRight, CircleHelp, Download, RefreshCw,
  Shirt, Sparkles, Upload, Video, X, ScanLine, ArrowLeft, LockKeyhole, Mail, UserRound, Eye, EyeOff
} from 'lucide-react'

const API = import.meta.env.VITE_API_BASE_URL || 'http://localhost:5000'
const garments = [
  { id: 1, name: 'Classic Denim Shirt', category: 'Shirts', color: 'Blue', price: '₹1,499', image: 'https://images.unsplash.com/photo-1596755094514-f87e34085b2c?w=900&q=85' },
  { id: 2, name: 'White Everyday Tee', category: 'T-Shirts', color: 'White', price: '₹699', image: 'https://images.unsplash.com/photo-1521572163474-6864f9cf17ab?w=900&q=85' },
  { id: 3, name: 'Casual Denim Jacket', category: 'Jackets', color: 'Indigo', price: '₹2,499', image: 'https://images.unsplash.com/photo-1551537482-f2075a1d41f2?w=900&q=85' },
  { id: 4, name: 'Relaxed Black Shirt', category: 'Shirts', color: 'Black', price: '₹1,299', image: 'https://images.unsplash.com/photo-1598033129183-c4f50c736f10?w=900&q=85' },
  { id: 5, name: 'Smart Casual Blazer', category: 'Jackets', color: 'Beige', price: '₹3,299', image: 'https://images.unsplash.com/photo-1591047139829-d91aecb6caea?w=900&q=85' },
  { id: 6, name: 'Everyday Blue Jeans', category: 'Bottoms', color: 'Blue', price: '₹1,799', image: 'https://images.unsplash.com/photo-1542272604-787c3835535d?w=900&q=85' },
]
const categories = ['All', 'Shirts', 'T-Shirts', 'Jackets', 'Bottoms']

export default function App() {
  const videoRef = useRef(null)
  const streamRef = useRef(null)
  const fileRef = useRef(null)
  const garmentUploadRef = useRef(null)
  const [cameraState, setCameraState] = useState('starting')
  const [cameraError, setCameraError] = useState('')
  const [photo, setPhoto] = useState(null)
  const [selected, setSelected] = useState(garments[0])
  const [category, setCategory] = useState('All')
  const [customGarment, setCustomGarment] = useState(null)
  const [result, setResult] = useState(null)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [health, setHealth] = useState(null)
  const [step, setStep] = useState(1)
  const [showQr, setShowQr] = useState(false)
  const [authMode, setAuthMode] = useState('signin')
  const [authToken, setAuthToken] = useState(() => sessionStorage.getItem('sts_auth_token') || '')
  const [authUser, setAuthUser] = useState(null)
  const [authChecking, setAuthChecking] = useState(true)
  const [authBusy, setAuthBusy] = useState(false)
  const [authError, setAuthError] = useState('')
  const [authName, setAuthName] = useState('')
  const [authEmail, setAuthEmail] = useState('')
  const [authPassword, setAuthPassword] = useState('')
  const [authConfirm, setAuthConfirm] = useState('')
  const [showPassword, setShowPassword] = useState(false)

  const authHeaders = authToken ? { Authorization: `Bearer ${authToken}` } : {}

  useEffect(() => {
    if (!authToken) { setAuthChecking(false); return }
    fetch(`${API}/api/auth/me`, { headers: { Authorization: `Bearer ${authToken}` } })
      .then(async r => { if (!r.ok) throw new Error('Your session has expired. Please sign in again.'); return r.json() })
      .then(data => setAuthUser(data.user))
      .catch(() => { sessionStorage.removeItem('sts_auth_token'); setAuthToken(''); setAuthUser(null) })
      .finally(() => setAuthChecking(false))
  }, [])

  async function submitAuth(e) {
    e.preventDefault(); setAuthError('')
    if (authMode === 'signup' && authPassword !== authConfirm) { setAuthError('Passwords do not match.'); return }
    setAuthBusy(true)
    try {
      const response = await fetch(`${API}/api/auth/${authMode === 'signup' ? 'signup' : 'login'}`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: authName, email: authEmail, password: authPassword })
      })
      const data = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(data.error || 'Unable to sign in. Please try again.')
      sessionStorage.setItem('sts_auth_token', data.token); setAuthToken(data.token); setAuthUser(data.user)
      setAuthPassword(''); setAuthConfirm('')
    } catch (err) { setAuthError(err.message || 'Something went wrong.') }
    finally { setAuthBusy(false) }
  }

  function signOut() {
    fetch(`${API}/api/auth/logout`, { method: 'POST', headers: authHeaders }).catch(() => {})
    sessionStorage.removeItem('sts_auth_token'); setAuthToken(''); setAuthUser(null); setStep(1); setPhoto(null); setResult(null)
    streamRef.current?.getTracks().forEach(t => t.stop()); streamRef.current = null
  }

  const activeGarment = customGarment || selected
  const visibleGarments = useMemo(() => garments.filter(g => category === 'All' || g.category === category), [category])

  useEffect(() => {
    if (!authUser) return
    fetch(`${API}/api/health`).then(r => r.json()).then(setHealth).catch(() => setHealth({ ok: false }))
    startCamera()
    return () => streamRef.current?.getTracks().forEach(t => t.stop())
  }, [authUser])

  async function startCamera() {
    setCameraState('starting')
    setCameraError('')
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 960 } }, audio: false })
      streamRef.current = stream
      if (videoRef.current) {
        videoRef.current.srcObject = stream
        await videoRef.current.play()
      }
      setCameraState('ready')
    } catch (e) {
      setCameraState('error')
      setCameraError(e.name === 'NotAllowedError' ? 'Camera permission was blocked. Allow camera access in your browser address bar, then try again.' : 'Camera unavailable. Connect a webcam or use the Upload Photo option.')
    }
  }

  function capture() {
    const video = videoRef.current
    if (!video || !video.videoWidth) return
    const canvas = document.createElement('canvas')
    canvas.width = video.videoWidth
    canvas.height = video.videoHeight
    const ctx = canvas.getContext('2d')
    ctx.translate(canvas.width, 0)
    ctx.scale(-1, 1)
    ctx.drawImage(video, 0, 0)
    canvas.toBlob(blob => {
      if (blob) {
        setPhoto(new File([blob], 'customer-photo.jpg', { type: 'image/jpeg' }))
        setResult(null)
        setStep(2)
      }
    }, 'image/jpeg', 0.92)
  }

  function uploadPerson(file) {
    if (!file) return
    if (!file.type.startsWith('image/')) return setMessage('Please select an image file.')
    setPhoto(file); setResult(null); setStep(2); setMessage('')
  }

  function uploadGarment(file) {
    if (!file) return
    if (!file.type.startsWith('image/')) return setMessage('Please select an image file for the garment.')
    setCustomGarment({ id: 'custom', name: file.name, category: 'Uploaded', color: 'Custom', price: '', file, image: URL.createObjectURL(file) })
    setMessage('')
  }

  async function generate() {
    if (!photo || !activeGarment) return
    setBusy(true); setMessage(''); setResult(null); setStep(3)
    try {
      const form = new FormData()
      form.append('person_image', photo, photo.name || 'customer.jpg')
      if (activeGarment.file) form.append('garment_image', activeGarment.file, activeGarment.file.name)
      else {
        const response = await fetch(activeGarment.image)
        if (!response.ok) throw new Error('Could not load the garment image. Check your internet connection or upload a garment photo.')
        const blob = await response.blob()
        form.append('garment_image', blob, `${activeGarment.id}.jpg`)
      }
      const response = await fetch(`${API}/api/try-on`, { method: 'POST', headers: authHeaders, body: form })
      if (!response.ok) {
        const data = await response.json().catch(() => ({}))
        throw new Error(data.error || `Try-on failed (${response.status}).`)
      }
      const blob = await response.blob()
      setResult(URL.createObjectURL(blob))
      setStep(4)
      if (health?.mock) setMessage('Mock mode is ON: this is a connection test, not an AI-generated outfit. Set TRYONCLOUD_MOCK=false for a real try-on.')
    } catch (e) {
      setMessage(e.message || 'Something went wrong. Please try again.')
      setStep(2)
    } finally {
      setBusy(false)
    }
  }

  function downloadResult() {
    if (!result) return
    const a = document.createElement('a'); a.href = result; a.download = 'style-transfer-virtual-try-on.png'; a.click()
  }

  function resetAll() {
    setPhoto(null); setResult(null); setStep(1); setMessage(''); setShowQr(false); setCustomGarment(null)
  }

  const resultUrl = result ? `${window.location.origin}/?result=${encodeURIComponent(result)}` : ''

  if (authChecking) return <div className="auth-loading"><div className="auth-loader"/><span>Preparing your style experience…</span></div>

  if (!authUser) return (
    <div className="auth-shell">
      <div className="auth-ambient auth-ambient-one"/><div className="auth-ambient auth-ambient-two"/>
      <header className="auth-topbar"><div className="brand"><div className="brand-mark"><ScanLine size={21}/></div><div><b>STYLE TRANSFER STUDIO</b><span>SMART & SUSTAINABLE WARDROBE</span></div></div><span className="auth-top-note">A NEW WAY TO DISCOVER YOUR STYLE</span></header>
      <main className="auth-main">
        <section className="auth-story"><div className="auth-kicker"><Sparkles size={14}/> THE FUTURE OF PERSONAL STYLE</div><h1>Style that feels<br/><em>uniquely you.</em></h1><p>Step into your personal fashion space. Explore new looks, experiment with confidence, and find the pieces that feel like you.</p>
          <div className="auth-art"><div className="auth-art-orbit orbit-a"/><div className="auth-art-orbit orbit-b"/><div className="auth-art-glow"/><div className="auth-art-card art-back"><img src="https://images.unsplash.com/photo-1591047139829-d91aecb6caea?w=600&q=85" alt="Tailored beige fashion"/><span>THE EDIT</span></div><div className="auth-art-card art-front"><img src="https://images.unsplash.com/photo-1596755094514-f87e34085b2c?w=600&q=85" alt="Classic blue shirt"/><span>YOUR NEXT LOOK</span></div><i className="auth-star star-one">✦</i><i className="auth-star star-two">✧</i></div>
          <div className="auth-benefits"><span><Check size={15}/> Personal style space</span><span><Check size={15}/> AI-powered try-on</span><span><Check size={15}/> Explore the collection</span></div>
        </section>
        <section className="auth-card">
          <div className="auth-card-heading"><span className="auth-mini-mark"><LockKeyhole size={17}/></span><div className="auth-kicker">YOUR PERSONAL WARDROBE</div><h2>{authMode === 'signup' ? 'Create your account' : 'Welcome back'}</h2><p>{authMode === 'signup' ? 'Create an account to begin your style journey.' : 'Sign in to continue to your Style Transfer Studio.'}</p></div>
          <div className="auth-tabs"><button className={authMode === 'signin' ? 'active' : ''} onClick={()=>{setAuthMode('signin');setAuthError('')}}>Sign In</button><button className={authMode === 'signup' ? 'active' : ''} onClick={()=>{setAuthMode('signup');setAuthError('')}}>Create Account</button></div>
          <form className="auth-form" onSubmit={submitAuth}>
            {authMode === 'signup' && <label>Full name<div className="auth-input-wrap"><UserRound size={17}/><input value={authName} onChange={e=>setAuthName(e.target.value)} placeholder="Your name" autoComplete="name" required minLength={2}/></div></label>}
            <label>Email address<div className="auth-input-wrap"><Mail size={17}/><input type="email" value={authEmail} onChange={e=>setAuthEmail(e.target.value)} placeholder="you@example.com" autoComplete="email" required/></div></label>
            <label>Password<div className="auth-input-wrap"><LockKeyhole size={17}/><input type={showPassword?'text':'password'} value={authPassword} onChange={e=>setAuthPassword(e.target.value)} placeholder="At least 8 characters" autoComplete={authMode==='signup'?'new-password':'current-password'} required minLength={8}/><button type="button" className="auth-eye" onClick={()=>setShowPassword(!showPassword)} aria-label="Toggle password visibility">{showPassword?<EyeOff size={17}/>:<Eye size={17}/>}</button></div></label>
            {authMode === 'signup' && <label>Confirm password<div className="auth-input-wrap"><LockKeyhole size={17}/><input type={showPassword?'text':'password'} value={authConfirm} onChange={e=>setAuthConfirm(e.target.value)} placeholder="Re-enter your password" autoComplete="new-password" required minLength={8}/></div></label>}
            {authError && <div className="auth-error" role="alert">{authError}</div>}
            <button className="auth-submit" type="submit" disabled={authBusy}>{authBusy ? 'Please wait…' : authMode === 'signup' ? 'Create my account' : 'Sign in to your studio'}<ChevronRight size={17}/></button>
          </form>
          <p className="auth-switch">{authMode === 'signup' ? 'Already have an account?' : 'New to Style Transfer Studio?'} <button onClick={()=>{setAuthMode(authMode==='signup'?'signin':'signup');setAuthError('')}}>{authMode === 'signup' ? 'Sign in' : 'Create an account'}</button></p>
          <div className="auth-secure"><LockKeyhole size={13}/> Your account details are securely sent to our server.</div>
        </section>
      </main>
      <footer className="auth-footer"><span>© 2026 STYLE TRANSFER STUDIO</span><span>SMARTER STYLE. BETTER CHOICES.</span></footer>
    </div>
  )

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="brand"><div className="brand-mark"><ScanLine size={21}/></div><div><b>STYLE TRANSFER STUDIO</b><span>SMART TRIAL ROOM</span></div></div>
        <div className="top-right"><span className="signed-in-user">Hi, {authUser?.name}</span><button className="signout-btn" onClick={signOut}>Sign out</button><span className={`status-dot ${cameraState === 'ready' ? 'on' : ''}`}></span><span>{cameraState === 'ready' ? 'Camera connected' : cameraState === 'error' ? 'Camera unavailable' : 'Connecting camera'}</span><span className="divider-v"></span><span className="store-label">IN-STORE EXPERIENCE</span></div>
      </header>

      <main className="main">
        <section className="intro">
          <div><div className="eyebrow"><Sparkles size={14}/> THE FUTURE OF FITTING</div><h1>Find your <em>perfect look.</em></h1><p>Stand in front of the camera, choose a piece from our collection, and see it on you.</p></div>
          <div className="hero-visual" aria-hidden="true">
            <div className="orbit orbit-one"></div><div className="orbit orbit-two"></div>
            <div className="hero-glow"></div>
            <div className="float-card float-card-back"><img src="https://images.unsplash.com/photo-1591047139829-d91aecb6caea?w=500&q=80" alt=""/><span>NEW SEASON</span></div>
            <div className="float-card float-card-front"><img src="https://images.unsplash.com/photo-1596755094514-f87e34085b2c?w=500&q=80" alt=""/><span>YOUR STYLE, REIMAGINED</span></div>
            <div className="floating-sparkle sparkle-a">✦</div><div className="floating-sparkle sparkle-b">✧</div>
            <div className="stepper">
              {['Your photo','Choose style','AI try-on','Your look'].map((s,i)=><div className={`step ${step===i+1?'active':''} ${step>i+1?'done':''}`} key={s}><span>{step>i+1?<Check size={13}/>:i+1}</span><small>{s}</small></div>)}
            </div>
          </div>
        </section>

        {step === 1 && <section className="capture-layout">
          <div className="camera-panel">
            <div className="panel-heading"><div><span className="eyebrow">01 / CUSTOMER CAMERA</span><h2>Step into the frame</h2></div><span className="live-pill"><i/> LIVE</span></div>
            <div className="camera-stage">
              {cameraState === 'ready' ? <video ref={videoRef} autoPlay playsInline muted className="camera-video"/> : <div className="camera-placeholder"><Camera size={42}/><b>{cameraState === 'starting' ? 'Starting your camera…' : 'Camera not available'}</b><span>{cameraError || 'Please wait a moment.'}</span></div>}
              <div className="frame-corners"><i/><i/><i/><i/></div>
              <div className="camera-hint"><ScanLine size={15}/> Position yourself in the centre</div>
            </div>
            {cameraError && <div className="inline-error">{cameraError}</div>}
            <div className="camera-actions"><button className="btn primary" onClick={capture} disabled={cameraState!=='ready'}><Camera size={17}/> Capture my photo</button><button className="btn secondary" onClick={()=>fileRef.current?.click()}><Upload size={17}/> Upload photo</button><input ref={fileRef} type="file" accept="image/*" hidden onChange={e=>uploadPerson(e.target.files?.[0])}/></div>
            <p className="privacy-note"><CircleHelp size={14}/> Your photo is used only to create this try-on. Ask the customer for consent before capturing.</p>
          </div>
          <aside className="side-note"><div className="side-icon"><Shirt size={22}/></div><h3>Your virtual fitting room</h3><p>Try different styles without changing clothes. Choose from the collection and preview your look in moments.</p><div className="side-feature"><span>01</span><div><b>Capture</b><small>Take a photo or upload one</small></div></div><div className="side-feature"><span>02</span><div><b>Choose</b><small>Browse the digital collection</small></div></div><div className="side-feature"><span>03</span><div><b>Try on</b><small>See your AI-generated look</small></div></div><div className="side-bottom">A smarter way to discover your style <Sparkles size={14}/></div></aside>
        </section>}

        {step === 2 && <section className="selection-layout">
          <div className="selection-main">
            <div className="section-head"><div><span className="eyebrow">02 / THE COLLECTION</span><h2>Choose your next look</h2><p>Select a garment to try on virtually.</p></div><button className="btn secondary small" onClick={()=>setStep(1)}><ArrowLeft size={15}/> Change photo</button></div>
            <div className="customer-chip">{photo && <img src={URL.createObjectURL(photo)} alt="Customer"/>}<span><b>Customer photo ready</b><small>Choose a garment below</small></span><Check className="check" size={18}/></div>
            <div className="filters">{categories.map(c=><button key={c} className={category===c?'filter active':'filter'} onClick={()=>setCategory(c)}>{c}</button>)}<button className="filter upload-filter" onClick={()=>garmentUploadRef.current?.click()}><Upload size={14}/> Upload garment</button><input ref={garmentUploadRef} type="file" accept="image/*" hidden onChange={e=>uploadGarment(e.target.files?.[0])}/></div>
            {customGarment && <div className="custom-selected"><span>Uploaded garment: {customGarment.name}</span><button onClick={()=>setCustomGarment(null)}><X size={15}/> Remove</button></div>}
            <div className="garment-grid">{visibleGarments.map(g=><button className={`garment-card ${!customGarment && selected.id===g.id?'selected':''}`} key={g.id} onClick={()=>{setSelected(g);setCustomGarment(null)}}><div className="garment-image"><img src={g.image} alt={g.name} loading="lazy"/>{!customGarment && selected.id===g.id && <span className="selected-tag"><Check size={12}/> SELECTED</span>}</div><div className="garment-info"><div><b>{g.name}</b><small>{g.color} · {g.category}</small></div><strong>{g.price}</strong></div></button>)}</div>
            {customGarment && <div className="custom-preview"><img src={customGarment.image} alt="Uploaded garment"/><div><b>{customGarment.name}</b><small>Custom garment selected</small></div></div>}
            <div className="selection-footer"><span><Check size={15}/> Selected: <b>{activeGarment.name}</b></span><button className="btn primary" onClick={generate} disabled={busy}>{busy?'Preparing…':'Start AI try-on'} <ChevronRight size={17}/></button></div>
          </div>
        </section>}

        {(step === 3 || step === 4) && <section className="result-layout">
          <div className="result-heading"><span className="eyebrow">03 / YOUR VIRTUAL FITTING</span><h2>{busy?'Creating your look…':'Your new look is ready.'}</h2><p>{busy?'Our AI is fitting the selected garment to your photo. This usually takes a little while.':'Here is your virtual try-on. Want to explore another style?'}</p></div>
          <div className="result-cards">
            <div className="result-card"><span className="result-label">YOUR PHOTO</span>{photo && <img src={URL.createObjectURL(photo)} alt="Original customer"/>}</div>
            <div className="result-card output-card"><span className="result-label">AI VIRTUAL TRY-ON</span>{result?<img src={result} alt="AI virtual try-on result"/>:<div className="processing"><div className="spinner"/><b>Creating your look</b><small>Matching garment and photo</small></div>}</div>
          </div>
          {message && <div className={health?.mock?'notice':'inline-error'}>{message}</div>}
          {!busy && result && <div className="result-actions"><button className="btn primary" onClick={downloadResult}><Download size={17}/> Download look</button><button className="btn secondary" onClick={()=>setShowQr(!showQr)}><ScanLine size={17}/> {showQr?'Hide QR code':'Share with QR'}</button><button className="btn secondary" onClick={()=>{setResult(null);setStep(2)}}><RefreshCw size={16}/> Try another garment</button><button className="btn text-btn" onClick={resetAll}>Start over</button></div>}
          {!busy && !result && <div className="result-actions"><button className="btn secondary" onClick={()=>setStep(2)}><ArrowLeft size={16}/> Back to collection</button><button className="btn secondary" onClick={resetAll}>Start over</button></div>}
          {showQr && result && <div className="qr-panel"><QRCodeSVG value={resultUrl} size={150} bgColor="#ffffff" fgColor="#18233b"/><div><b>Scan to open this result</b><small>For a real phone-to-kiosk share, host the result on a public HTTPS URL. This local preview URL is only available in this browser session.</small></div></div>}
        </section>}

        {message && step===2 && <div className="inline-error page-error">{message}</div>}
      </main>
      <footer><span>© 2026 STYLE TRANSFER STUDIO</span><span>SMARTER STYLE. BETTER CHOICES.</span></footer>
    </div>
  )
}
