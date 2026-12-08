import os, re, json, secrets, threading, time, hashlib, base64
from datetime import datetime, timedelta, timezone
from typing import Optional
from uuid import uuid4

from fastapi import FastAPI, Depends, HTTPException, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.security import OAuth2PasswordBearer, OAuth2PasswordRequestForm
from jose import jwt, JWTError
from passlib.context import CryptContext
from cryptography.fernet import Fernet, InvalidToken
from pydantic import BaseModel, Field
from dotenv import load_dotenv
load_dotenv()
from sqlalchemy import text, create_engine, String, Integer, Boolean, DateTime, Float, ForeignKey, Text, UniqueConstraint
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column, relationship, sessionmaker, Session

APP_NAME = os.getenv('APP_NAME', 'MS Cloud')
def _normalise_db_url(url: str) -> str:
    """Render Postgres gives postgres://...; SQLAlchemy needs postgresql+psycopg2://..."""
    if url.startswith('postgres://'): url = 'postgresql://' + url[len('postgres://'):]
    if url.startswith('postgresql://'): url = 'postgresql+psycopg2://' + url[len('postgresql://'):]
    return url
DATABASE_URL = _normalise_db_url(os.getenv('DATABASE_URL', 'sqlite:///./industrial_cloud.db'))
JWT_SECRET = os.getenv('JWT_SECRET', 'local-development-secret-change-before-deployment')
JWT_ALGORITHM = 'HS256'
JWT_EXPIRE_MINUTES = int(os.getenv('JWT_EXPIRE_MINUTES', '720'))
PLC_DATA_TIMEOUT_SECONDS = max(5, int(os.getenv('PLC_DATA_TIMEOUT_SECONDS', '60')))
ADMIN_USERNAME = os.getenv('ADMIN_USERNAME', 'admin')
ADMIN_PASSWORD = os.getenv('ADMIN_PASSWORD', 'ChangeMe_123!')
APP_VERSION = '2.5.0'
COMPANY_NAME = 'Mohit Soni Innovation'
# Only the newest N messages are kept per topic so the database never grows (v2.5.0).
MESSAGE_LOG_LIMIT = max(1, int(os.getenv('MESSAGE_LOG_LIMIT', '5')))
WIDGET_TYPES = {'value', 'gauge', 'tank', 'bar', 'status', 'motor', 'flow', 'trend', 'chart'}

engine = create_engine(DATABASE_URL, connect_args={'check_same_thread': False} if DATABASE_URL.startswith('sqlite') else {}, **({} if DATABASE_URL.startswith('sqlite') else {'pool_pre_ping': True}))
SessionLocal = sessionmaker(bind=engine, autoflush=False, autocommit=False)
class Base(DeclarativeBase): pass

class User(Base):
    __tablename__='users'
    id: Mapped[int]=mapped_column(primary_key=True)
    username: Mapped[str]=mapped_column(String(120), unique=True, index=True)
    password_hash: Mapped[str]=mapped_column(String(255))
    role: Mapped[str]=mapped_column(String(20), default='admin')
    customer_id: Mapped[Optional[int]]=mapped_column(ForeignKey('customers.id'), nullable=True)
    is_active: Mapped[bool]=mapped_column(Boolean, default=True)
    password_enc: Mapped[Optional[str]]=mapped_column(Text, nullable=True)  # reversible copy so the admin can view the customer's last password

class Customer(Base):
    __tablename__='customers'
    id: Mapped[int]=mapped_column(primary_key=True)
    customer_code: Mapped[str]=mapped_column(String(32), unique=True, index=True)
    name: Mapped[str]=mapped_column(String(200))
    email: Mapped[Optional[str]]=mapped_column(String(255), nullable=True)
    site: Mapped[Optional[str]]=mapped_column(String(200), nullable=True)
    status: Mapped[str]=mapped_column(String(20), default='active')
    created_at: Mapped[datetime]=mapped_column(DateTime, default=datetime.utcnow)
    gateways: Mapped[list['Gateway']]=relationship(back_populates='customer', cascade='all, delete-orphan')
    dashboards: Mapped[list['Dashboard']]=relationship(back_populates='customer', cascade='all, delete-orphan')

class Gateway(Base):
    __tablename__='gateways'
    id: Mapped[int]=mapped_column(primary_key=True)
    customer_id: Mapped[int]=mapped_column(ForeignKey('customers.id'), index=True)
    name: Mapped[str]=mapped_column(String(160))
    broker_host: Mapped[str]=mapped_column(String(255))
    broker_port: Mapped[int]=mapped_column(Integer, default=1883)
    username: Mapped[Optional[str]]=mapped_column(String(255), nullable=True)
    password_enc: Mapped[Optional[str]]=mapped_column(Text, nullable=True)
    base_topic: Mapped[str]=mapped_column(String(255), default='ms900')
    tls: Mapped[bool]=mapped_column(Boolean, default=False)
    client_id: Mapped[str]=mapped_column(String(120), default='')
    enabled: Mapped[bool]=mapped_column(Boolean, default=False)
    connection_state: Mapped[str]=mapped_column(String(30), default='disconnected')
    last_error: Mapped[Optional[str]]=mapped_column(Text, nullable=True)
    last_message_at: Mapped[Optional[datetime]]=mapped_column(DateTime, nullable=True)
    messages_received: Mapped[int]=mapped_column(Integer, default=0)
    online_topic: Mapped[Optional[str]]=mapped_column(String(500), nullable=True)  # optional: only these topic(s) decide PLC online
    last_online_at: Mapped[Optional[datetime]]=mapped_column(DateTime, nullable=True)
    customer: Mapped[Customer]=relationship(back_populates='gateways')

class Tag(Base):
    __tablename__='tags'
    id: Mapped[int]=mapped_column(primary_key=True)
    customer_id: Mapped[int]=mapped_column(ForeignKey('customers.id'), index=True)
    gateway_id: Mapped[int]=mapped_column(ForeignKey('gateways.id'), index=True)
    name: Mapped[str]=mapped_column(String(180))
    topic: Mapped[str]=mapped_column(String(500), unique=True)
    data_type: Mapped[str]=mapped_column(String(40), default='auto')
    unit: Mapped[Optional[str]]=mapped_column(String(40), nullable=True)
    last_value: Mapped[Optional[str]]=mapped_column(Text, nullable=True)
    quality: Mapped[Optional[str]]=mapped_column(String(40), nullable=True)
    last_seen: Mapped[Optional[datetime]]=mapped_column(DateTime, nullable=True)

class MQTTTopic(Base):
    __tablename__='mqtt_topics'
    __table_args__=(UniqueConstraint('gateway_id','topic',name='uq_mqtt_topic_gateway_topic'),)
    id: Mapped[int]=mapped_column(primary_key=True)
    customer_id: Mapped[int]=mapped_column(ForeignKey('customers.id'), index=True)
    gateway_id: Mapped[int]=mapped_column(ForeignKey('gateways.id'), index=True)
    topic: Mapped[str]=mapped_column(String(500), index=True)
    name: Mapped[str]=mapped_column(String(180))
    last_value: Mapped[Optional[str]]=mapped_column(Text, nullable=True)
    quality: Mapped[Optional[str]]=mapped_column(String(40), nullable=True)
    last_seen: Mapped[Optional[datetime]]=mapped_column(DateTime, nullable=True)
    message_count: Mapped[int]=mapped_column(Integer, default=0)

class MQTTMessage(Base):
    __tablename__='mqtt_messages'
    id: Mapped[int]=mapped_column(primary_key=True)
    customer_id: Mapped[int]=mapped_column(ForeignKey('customers.id'), index=True)
    gateway_id: Mapped[int]=mapped_column(ForeignKey('gateways.id'), index=True)
    topic: Mapped[str]=mapped_column(String(500), index=True)
    payload: Mapped[str]=mapped_column(Text)
    qos: Mapped[int]=mapped_column(Integer, default=0)
    retain: Mapped[bool]=mapped_column(Boolean, default=False)
    received_at: Mapped[datetime]=mapped_column(DateTime, default=datetime.utcnow, index=True)

class Dashboard(Base):
    __tablename__='dashboards'
    id: Mapped[int]=mapped_column(primary_key=True)
    customer_id: Mapped[int]=mapped_column(ForeignKey('customers.id'), index=True)
    title: Mapped[str]=mapped_column(String(180))
    published: Mapped[bool]=mapped_column(Boolean, default=False)
    enabled: Mapped[bool]=mapped_column(Boolean, default=True)
    layout_json: Mapped[str]=mapped_column(Text, default='[]')
    updated_at: Mapped[datetime]=mapped_column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)
    customer: Mapped[Customer]=relationship(back_populates='dashboards')

class AppSetting(Base):
    __tablename__='app_settings'
    key: Mapped[str]=mapped_column(String(60), primary_key=True)
    value: Mapped[Optional[str]]=mapped_column(Text, nullable=True)

Base.metadata.create_all(engine)
# Lightweight additive migration for existing local SQLite databases.
if DATABASE_URL.startswith('sqlite'):
    from sqlalchemy import inspect, text
    def _add_missing_columns(table, specs):
        cols={c['name'] for c in inspect(engine).get_columns(table)}
        with engine.begin() as conn:
            for name, ddl in specs.items():
                if name not in cols: conn.execute(text(f'ALTER TABLE {table} ADD COLUMN {name} {ddl}'))
    _add_missing_columns('gateways', {'last_error':'TEXT','last_message_at':'DATETIME','messages_received':'INTEGER NOT NULL DEFAULT 0','online_topic':'VARCHAR(500)','last_online_at':'DATETIME'})
    _add_missing_columns('users', {'password_enc':'TEXT'})
    _add_missing_columns('dashboards', {'enabled':'BOOLEAN NOT NULL DEFAULT 1'})
pwd_context=CryptContext(schemes=['bcrypt'], deprecated='auto')
_FERNET_KEY=base64.urlsafe_b64encode(hashlib.sha256((JWT_SECRET+'|mqtt-credentials').encode()).digest())
_fernet=Fernet(_FERNET_KEY)
def encrypt_secret(value: Optional[str]): return _fernet.encrypt(value.encode()).decode() if value else None
def decrypt_secret(value: Optional[str]):
    if not value: return ''
    try: return _fernet.decrypt(value.encode()).decode()
    except InvalidToken: raise RuntimeError('MQTT credential encryption key changed; restore original JWT_SECRET or re-enter broker password')
oauth2_scheme=OAuth2PasswordBearer(tokenUrl='/api/auth/login')

def db_dep():
    db=SessionLocal()
    try: yield db
    finally: db.close()

def get_setting(db: Session, key: str, default=None):
    row=db.get(AppSetting,key)
    return row.value if row and row.value is not None else default
def set_setting(db: Session, key: str, value):
    row=db.get(AppSetting,key)
    if row is None: db.add(AppSetting(key=key,value=value))
    else: row.value=value

def split_topics(value):
    """'a/b, c/d' -> ['a/b','c/d']. One customer gateway can listen to several base topics."""
    out=[]
    for part in re.split(r'[,\n;]+', value or ''):
        t=part.strip().strip('/') if part.strip()!='#' else '#'
        if t and t not in out: out.append(t)
    return out[:20]
def normalise_topics(value, fallback='ms900'):
    return ','.join(split_topics(value)) or fallback

def get_user(db: Session, username: str): return db.query(User).filter(User.username==username).first()
def make_token(user: User):
    payload={'sub':user.username,'role':user.role,'customer_id':user.customer_id,'exp':datetime.now(timezone.utc)+timedelta(minutes=JWT_EXPIRE_MINUTES)}
    return jwt.encode(payload, JWT_SECRET, algorithm=JWT_ALGORITHM)
def current_user(token: str=Depends(oauth2_scheme), db: Session=Depends(db_dep)):
    err=HTTPException(status_code=401, detail='Invalid or expired login', headers={'WWW-Authenticate':'Bearer'})
    try: data=jwt.decode(token, JWT_SECRET, algorithms=[JWT_ALGORITHM]); username=data.get('sub')
    except JWTError: raise err
    user=get_user(db, username) if username else None
    if not user or not user.is_active: raise err
    if user.role=='customer':
        c=db.get(Customer,user.customer_id)
        if not c or c.status!='active': raise err
    return user
def admin_only(user: User=Depends(current_user)):
    if user.role!='admin': raise HTTPException(403, 'Admin access required')
    return user
def customer_scope(user: User, customer_id: int):
    if user.role!='admin' and user.customer_id!=customer_id: raise HTTPException(403, 'Customer access denied')
def topic_matches(flt, topic):
    """MQTT filter match (supports + and #). A plain topic matches itself and, like the base topics, everything below it."""
    f=flt.strip('/').split('/'); t=topic.strip('/').split('/')
    for i,part in enumerate(f):
        if part=='#': return True
        if i>=len(t): return False
        if part!='+' and part!=t[i]: return False
    return len(f)==len(t) or not any(x in ('+','#') for x in f)
OFFLINE_WORDS={'offline','off','false','0','disconnected','disconnect','stopped','stop','down','dead','lost','error','fault','unavailable','no'}
def payload_says_online(parsed):
    """Online-topic payload check. Accepts plain text (offline), bool/number, or JSON like
    {"state":"OFFLINE"} / {"status":"stopped"} / {"online":false} / {"value":0}. Anything not offline-like counts as online."""
    val=parsed
    if isinstance(parsed,dict):
        for k in ('state','status','online','value'):
            if k in parsed: val=parsed[k]; break
    if isinstance(val,(dict,list)): return True
    return str(val).strip().strip('"').lower() not in OFFLINE_WORDS
def online_topic_list(g):
    return split_topics(getattr(g,'online_topic',None))
def gateway_is_online(g, now=None):
    """PLC online is based on fresh telemetry, never broker socket state.
    If an Online topic ID is configured, only messages on that topic count; otherwise any gateway message does."""
    online_stamp = g.last_online_at if online_topic_list(g) else g.last_message_at
    if not online_stamp: return False
    now = now or datetime.utcnow()
    stamp = online_stamp
    if stamp.tzinfo is not None: stamp = stamp.replace(tzinfo=None)
    return (now - stamp).total_seconds() <= PLC_DATA_TIMEOUT_SECONDS

def offline_value(value):
    try: parsed = json.loads(value) if isinstance(value, str) else value
    except Exception: parsed = value
    return False if isinstance(parsed, bool) else (0 if isinstance(parsed, (int, float)) else '—')

def customer_dict(c, db):
    login=db.query(User).filter_by(customer_id=c.id,role='customer').first()
    return {'login_username':login.username if login else None,'has_password':bool(login and login.password_enc),'id':c.id,'customer_id':c.customer_code,'name':c.name,'email':c.email,'site':c.site,'status':c.status,'gateways':db.query(Gateway).filter_by(customer_id=c.id).count(),'dashboards':db.query(Dashboard).filter_by(customer_id=c.id).count()}

def seed_admin():
    db=SessionLocal()
    try:
        if not get_user(db, ADMIN_USERNAME):
            db.add(User(username=ADMIN_USERNAME,password_hash=pwd_context.hash(ADMIN_PASSWORD),role='admin'))
            db.commit()
    finally: db.close()
seed_admin()

app=FastAPI(title=APP_NAME, version=APP_VERSION, description='Mohit Soni Innovation - Industrial MQTT Cloud / MS Cloud')

origins=[x.strip() for x in os.getenv('CORS_ORIGINS','http://localhost:3000').split(',') if x.strip()]
app.add_middleware(CORSMiddleware, allow_origins=origins, allow_origin_regex=r'https?://(localhost|127\.0\.0\.1|\d{1,3}(?:\.\d{1,3}){3})(:\d+)?', allow_credentials=True, allow_methods=['*'], allow_headers=['*'])

class CustomerIn(BaseModel): name:str=Field(min_length=2,max_length=200); email:Optional[str]=None; site:Optional[str]=None; username:Optional[str]=None; password:Optional[str]=Field(default=None,max_length=72)
class GatewayIn(BaseModel): customer_id:int; name:str; broker_host:str; broker_port:int=1883; username:Optional[str]=None; password:Optional[str]=None; base_topic:str='ms900'; tls:bool=False; client_id:Optional[str]=None; online_topic:Optional[str]=None
class TagIn(BaseModel): gateway_id:int; name:str; topic:str; data_type:str='auto'; unit:Optional[str]=None
class DashboardIn(BaseModel): customer_id:int; title:str=Field(min_length=1,max_length=180); published:bool=False; enabled:bool=True; widgets:list[dict]=[]
class DashboardUpdate(BaseModel): title:Optional[str]=Field(default=None,min_length=1,max_length=180); published:Optional[bool]=None; enabled:Optional[bool]=None; widgets:Optional[list[dict]]=None
class TelemetryIn(BaseModel): topic:str; payload:dict

@app.get('/health')
def health():
    warnings=[]
    if JWT_SECRET.startswith('local-development') or JWT_SECRET.startswith('CHANGE_THIS'): warnings.append('JWT_SECRET is not set to a private value.')
    if ADMIN_PASSWORD=='ChangeMe_123!': warnings.append('ADMIN_PASSWORD is still the default.')
    return {'status':'ok' if not warnings else 'warning','service':APP_NAME,'version':APP_VERSION,'database':'sqlite' if DATABASE_URL.startswith('sqlite') else 'postgres','warnings':warnings,'time':datetime.now(timezone.utc).isoformat()}

@app.post('/api/auth/login')
def login(form: OAuth2PasswordRequestForm=Depends(), db:Session=Depends(db_dep)):
    user=get_user(db,form.username)
    if not user:
        customer=db.query(Customer).filter(Customer.customer_code==form.username.strip()).first()
        if customer: user=db.query(User).filter_by(customer_id=customer.id,role='customer').first()
    if not user or not pwd_context.verify(form.password,user.password_hash) or not user.is_active: raise HTTPException(401,'Username or password is incorrect')
    default_pw=user.role=='admin' and pwd_context.verify(ADMIN_PASSWORD,user.password_hash)
    return {'access_token':make_token(user),'token_type':'bearer','role':user.role,'username':user.username,'customer_id':user.customer_id,'default_password':default_pw}

@app.get('/api/auth/me')
def me(db:Session=Depends(db_dep),user:User=Depends(current_user)):
    c=db.get(Customer,user.customer_id) if user.customer_id else None
    return {'username':user.username,'role':user.role,'customer_id':user.customer_id,'customer_name':c.name if c else None,'customer_code':c.customer_code if c else None,'site':c.site if c else None}

def branding_dict(db):
    return {'app_name':APP_NAME,'version':APP_VERSION,'company':get_setting(db,'company',COMPANY_NAME),'tagline':get_setting(db,'tagline','Industrial IoT Cloud'),'logo':get_setting(db,'logo')}

@app.get('/api/branding')
def branding(db:Session=Depends(db_dep)):
    # Public on purpose: the login screens need the logo before anyone signs in.
    return branding_dict(db)

class AboutIn(BaseModel):
    company:Optional[str]=Field(default=None,min_length=1,max_length=120)
    tagline:Optional[str]=Field(default=None,max_length=160)
    logo:Optional[str]=None
    remove_logo:bool=False

@app.get('/api/about')
def about(db:Session=Depends(db_dep),user:User=Depends(admin_only)):
    return {**branding_dict(db),'admin_username':user.username,'message_log_limit':MESSAGE_LOG_LIMIT,'plc_timeout_seconds':PLC_DATA_TIMEOUT_SECONDS}

@app.patch('/api/about')
def update_about(p:AboutIn,db:Session=Depends(db_dep),user:User=Depends(admin_only)):
    if p.company is not None: set_setting(db,'company',p.company.strip())
    if p.tagline is not None: set_setting(db,'tagline',p.tagline.strip())
    if p.remove_logo: set_setting(db,'logo',None)
    elif p.logo is not None:
        if not re.match(r'^data:image/(png|jpeg|webp|svg\+xml);base64,[A-Za-z0-9+/=]+$',p.logo) or len(p.logo)>700_000:
            raise HTTPException(400,'Logo must be a PNG, JPG, WEBP or SVG image under about 500 KB')
        set_setting(db,'logo',p.logo)
    db.commit(); return {'saved':True,**branding_dict(db)}

class CredentialChange(BaseModel):
    current_password:str=Field(min_length=1,max_length=128)
    new_username:Optional[str]=Field(default=None,min_length=3,max_length=120)
    new_password:Optional[str]=Field(default=None,min_length=10,max_length=72)

@app.post('/api/auth/change-credentials')
def change_credentials(p:CredentialChange,db:Session=Depends(db_dep),user:User=Depends(admin_only)):
    if not pwd_context.verify(p.current_password,user.password_hash): raise HTTPException(400,'Current password is incorrect')
    if not p.new_username and not p.new_password: raise HTTPException(400,'Enter a new username or a new password')
    if p.new_username and p.new_username.strip()!=user.username:
        name=p.new_username.strip()
        if db.query(User).filter(User.username==name,User.id!=user.id).first(): raise HTTPException(409,'This username is already used')
        user.username=name
    if p.new_password: user.password_hash=pwd_context.hash(p.new_password)
    db.commit()
    # The login token is tied to the username, so hand back a fresh one.
    return {'updated':True,'username':user.username,'password_changed':bool(p.new_password),'access_token':make_token(user)}

class PasswordChange(BaseModel):
    current_password:str=Field(min_length=1,max_length=128)
    new_password:str=Field(min_length=10,max_length=72)

@app.post('/api/auth/change-password')
def change_own_password(p:PasswordChange,db:Session=Depends(db_dep),user:User=Depends(current_user)):
    if not pwd_context.verify(p.current_password,user.password_hash): raise HTTPException(400,'Current password is incorrect')
    user.password_hash=pwd_context.hash(p.new_password)
    if user.role=='customer': user.password_enc=None
    db.commit()
    return {'updated':True,'message':'Password changed. Please sign in again on other devices.'}

@app.get('/api/customers')
def customers(db:Session=Depends(db_dep), user:User=Depends(admin_only)):
    return [customer_dict(c,db) for c in db.query(Customer).order_by(Customer.id.desc()).all()]

@app.post('/api/customers',status_code=201)
def create_customer(p:CustomerIn,db:Session=Depends(db_dep),user:User=Depends(admin_only)):
    if not p.name.strip(): raise HTTPException(400,'Customer name required')
    code='CUST-'+secrets.token_hex(4).upper()
    while db.query(Customer).filter_by(customer_code=code).first(): code='CUST-'+secrets.token_hex(4).upper()
    c=Customer(customer_code=code,name=p.name.strip(),email=p.email,site=p.site,status='active'); db.add(c); db.flush()
    username=(p.username or code.lower()).strip()
    password=p.password or secrets.token_urlsafe(10)
    if get_user(db,username): raise HTTPException(409,'Username already exists')
    db.add(User(username=username,password_hash=pwd_context.hash(password),password_enc=encrypt_secret(password),role='customer',customer_id=c.id)); db.commit(); db.refresh(c)
    return {**customer_dict(c,db),'login_username':username,'temporary_password':password}

class CustomerUpdate(BaseModel):
    name:Optional[str]=None; email:Optional[str]=None; site:Optional[str]=None; status:Optional[str]=None
class CustomerCredentials(BaseModel):
    customer_id:Optional[str]=Field(default=None,min_length=4,max_length=32)
    username:Optional[str]=Field(default=None,min_length=3,max_length=120)
    password:Optional[str]=Field(default=None,min_length=10,max_length=72)

@app.patch('/api/customers/{cid}')
def update_customer(cid:int,p:CustomerUpdate,db:Session=Depends(db_dep),user:User=Depends(admin_only)):
    c=db.get(Customer,cid)
    if not c: raise HTTPException(404,'Customer not found')
    if p.name is not None:
        if not p.name.strip(): raise HTTPException(400,'Customer name cannot be empty')
        c.name=p.name.strip()
    if p.email is not None: c.email=p.email or None
    if p.site is not None: c.site=p.site or None
    if p.status is not None:
        if p.status not in ('active','disabled'): raise HTTPException(400,'Invalid status')
        c.status=p.status
    db.commit(); return customer_dict(c,db)

@app.patch('/api/customers/{cid}/credentials')
def update_customer_credentials(cid:int,p:CustomerCredentials,db:Session=Depends(db_dep),user:User=Depends(admin_only)):
    c=db.get(Customer,cid)
    if not c: raise HTTPException(404,'Customer not found')
    u=db.query(User).filter_by(customer_id=cid,role='customer').first()
    if not u: raise HTTPException(404,'Customer login not found')
    if p.customer_id:
        new_code=p.customer_id.strip().upper()
        if db.query(Customer).filter(Customer.customer_code==new_code,Customer.id!=cid).first(): raise HTTPException(409,'Customer ID already exists')
        c.customer_code=new_code
    if p.username:
        new_name=p.username.strip()
        other=db.query(User).filter(User.username==new_name,User.id!=u.id).first()
        if other: raise HTTPException(409,'Login ID already exists')
        u.username=new_name
    if p.password: u.password_hash=pwd_context.hash(p.password); u.password_enc=encrypt_secret(p.password)
    db.commit()
    return {'updated':True,'customer_id':c.customer_code,'login_username':u.username,'password_changed':bool(p.password)}

@app.get('/api/customers/{cid}/password')
def customer_password(cid:int,db:Session=Depends(db_dep),user:User=Depends(admin_only)):
    u=db.query(User).filter_by(customer_id=cid,role='customer').first()
    if not u: raise HTTPException(404,'Customer login not found')
    pw=None
    try: pw=decrypt_secret(u.password_enc) if u.password_enc else None
    except RuntimeError: pw=None
    return {'login_username':u.username,'password':pw}

@app.delete('/api/customers/{cid}')
def delete_customer(cid:int,db:Session=Depends(db_dep),user:User=Depends(admin_only)):
    # Backward-compatible safe delete: archive/deactivate; retain gateway and telemetry history.
    c=db.get(Customer,cid)
    if not c: raise HTTPException(404,'Customer not found')
    c.status='disabled'
    for account in db.query(User).filter_by(customer_id=cid).all(): account.is_active=False
    for gw in db.query(Gateway).filter_by(customer_id=cid).all():
        with _mqtt_lock:
            _mqtt_starting.discard(gw.id)
            client=_mqtt_clients.pop(gw.id,None)
        if client:
            try: client.disconnect(); client.loop_stop()
            except Exception: pass
        gw.enabled=False; gw.connection_state='disabled'
    db.commit(); return {'deleted':False,'archived':True,'customer_id':cid,'message':'Customer archived; related gateways and telemetry retained.'}

@app.patch('/api/customers/{cid}/status')
def customer_status(cid:int,status_value:str,db:Session=Depends(db_dep),user:User=Depends(admin_only)):
    c=db.get(Customer,cid)
    if not c: raise HTTPException(404,'Customer not found')
    if status_value not in ('active','disabled'): raise HTTPException(400,'Invalid status')
    c.status=status_value
    if status_value=='disabled':
        for gw in db.query(Gateway).filter_by(customer_id=cid).all():
            with _mqtt_lock:
                _mqtt_starting.discard(gw.id)
                client=_mqtt_clients.pop(gw.id,None)
            if client:
                try: client.disconnect(); client.loop_stop()
                except Exception: pass
            gw.enabled=False; gw.connection_state='disabled'
    for account in db.query(User).filter_by(customer_id=cid).all(): account.is_active=(status_value=='active')
    db.commit(); return customer_dict(c,db)

@app.get('/api/gateways')
def gateways(customer_id:Optional[int]=None,db:Session=Depends(db_dep),user:User=Depends(current_user)):
    q=db.query(Gateway)
    if user.role!='admin': q=q.filter(Gateway.customer_id==user.customer_id)
    elif customer_id: q=q.filter(Gateway.customer_id==customer_id)
    return [{'id':g.id,'customer_id':g.customer_id,'name':g.name,'broker_host':g.broker_host,'broker_port':g.broker_port,'base_topic':g.base_topic,'topics':split_topics(g.base_topic),'online_topic':g.online_topic or '','online_topics':online_topic_list(g),'last_online_at':g.last_online_at.isoformat() if g.last_online_at else None,'tls':g.tls,'username':g.username,'client_id':g.client_id,'enabled':g.enabled,'connection_state':g.connection_state,'plc_status':'ONLINE' if gateway_is_online(g) else 'OFFLINE','last_error':g.last_error,'last_message_at':g.last_message_at.isoformat() if g.last_message_at else None,'messages_received':g.messages_received} for g in q.all()]

@app.post('/api/gateways',status_code=201)
def add_gateway(p:GatewayIn,db:Session=Depends(db_dep),user:User=Depends(admin_only)):
    if not db.get(Customer,p.customer_id): raise HTTPException(404,'Customer not found')
    g=Gateway(customer_id=p.customer_id,name=p.name,broker_host=p.broker_host,broker_port=p.broker_port,username=p.username,password_enc=encrypt_secret(p.password),base_topic=normalise_topics(p.base_topic),online_topic=','.join(split_topics(p.online_topic)) or None,tls=p.tls,client_id=p.client_id or 'ms900-cloud-'+uuid4().hex[:8])
    db.add(g); db.commit(); db.refresh(g)
    return {'id':g.id,'customer_id':g.customer_id,'name':g.name,'connection_state':g.connection_state}

class GatewayUpdate(BaseModel):
    customer_id:Optional[int]=None; name:Optional[str]=None; broker_host:Optional[str]=None; broker_port:Optional[int]=None
    username:Optional[str]=None; password:Optional[str]=None; base_topic:Optional[str]=None; tls:Optional[bool]=None
    client_id:Optional[str]=None; enabled:Optional[bool]=None; online_topic:Optional[str]=None

@app.patch('/api/gateways/{gateway_id}')
def update_gateway(gateway_id:int,p:GatewayUpdate,db:Session=Depends(db_dep),user:User=Depends(admin_only)):
    g=db.get(Gateway,gateway_id)
    if not g: raise HTTPException(404,'Gateway not found')
    if p.customer_id is not None and not db.get(Customer,p.customer_id): raise HTTPException(404,'Customer not found')
    client=_mqtt_clients.pop(gateway_id,None)
    if client:
        try: client.disconnect(); client.loop_stop()
        except Exception: pass
    for field in ('customer_id','name','broker_host','broker_port','username','base_topic','tls','client_id','enabled'):
        value=getattr(p,field)
        if value is not None: setattr(g,field,value)
    if p.base_topic is not None: g.base_topic=normalise_topics(p.base_topic)
    if p.online_topic is not None:
        new_online=','.join(split_topics(p.online_topic)) or None
        if new_online!=(g.online_topic or None): g.last_online_at=None  # old signal must not keep the PLC online under a new topic
        g.online_topic=new_online
    if p.password is not None: g.password_enc=encrypt_secret(p.password)
    g.connection_state='disconnected'; g.last_error=None; db.commit()
    if g.enabled:
        g.connection_state='connecting'; db.commit(); threading.Thread(target=start_mqtt_gateway,args=(gateway_id,),daemon=True).start()
    return {'updated':True,'id':g.id,'connection_state':g.connection_state}

@app.delete('/api/gateways/{gateway_id}')
def delete_gateway(gateway_id:int,db:Session=Depends(db_dep),user:User=Depends(admin_only)):
    g=db.get(Gateway,gateway_id)
    if not g: raise HTTPException(404,'Gateway not found')
    with _mqtt_lock:
        _mqtt_starting.discard(gateway_id)
        client=_mqtt_clients.pop(gateway_id,None)
    if client:
        try: client.disconnect(); client.loop_stop()
        except Exception: pass
    # Keep discovered topic/message history; remove only gateway-owned records and mappings.
    db.query(MQTTMessage).filter_by(gateway_id=gateway_id).delete(synchronize_session=False)
    db.query(MQTTTopic).filter_by(gateway_id=gateway_id).delete(synchronize_session=False)
    db.query(Tag).filter_by(gateway_id=gateway_id).delete(synchronize_session=False)
    db.delete(g); db.commit()
    return {'deleted':True,'gateway_id':gateway_id}

@app.get('/api/gateways/{gateway_id}/status')
def gateway_status(gateway_id:int,db:Session=Depends(db_dep),user:User=Depends(current_user)):
    g=db.get(Gateway,gateway_id)
    if not g: raise HTTPException(404,'Gateway not found')
    customer_scope(user,g.customer_id)
    return {'id':g.id,'state':g.connection_state,'plc_status':'ONLINE' if gateway_is_online(g) else 'OFFLINE','enabled':g.enabled,'last_error':g.last_error,'last_message_at':g.last_message_at.isoformat() if g.last_message_at else None,'online_topic':g.online_topic or '','last_online_at':g.last_online_at.isoformat() if g.last_online_at else None,'timeout_seconds':PLC_DATA_TIMEOUT_SECONDS,'messages_received':g.messages_received}

@app.post('/api/gateways/{gateway_id}/test')
def test_gateway(gateway_id:int,db:Session=Depends(db_dep),user:User=Depends(admin_only)):
    g=db.get(Gateway,gateway_id)
    if not g: raise HTTPException(404,'Gateway not found')
    try:
        import paho.mqtt.client as mqtt
        client=mqtt.Client(mqtt.CallbackAPIVersion.VERSION2,client_id='mqttcloud-test-'+uuid4().hex[:8])
        if g.username: client.username_pw_set(g.username,decrypt_secret(g.password_enc))
        if g.tls: client.tls_set()
        client.connect(g.broker_host,g.broker_port,keepalive=15)
        client.disconnect()
        return {'success':True,'message':'TCP/MQTT broker connection accepted. This does not yet prove tag topics or payloads.'}
    except Exception as e:
        return {'success':False,'message':str(e),'hint':'Check broker IP, port, firewall, username/password and TLS settings.'}

@app.post('/api/tags',status_code=201)
def add_tag(p:TagIn,db:Session=Depends(db_dep),user:User=Depends(admin_only)):
    g=db.get(Gateway,p.gateway_id)
    if not g: raise HTTPException(404,'Gateway not found')
    topic=p.topic.strip().strip('/')
    if db.query(Tag).filter_by(topic=topic).first(): raise HTTPException(409,'Topic already mapped')
    t=Tag(customer_id=g.customer_id,gateway_id=g.id,name=p.name,topic=topic,data_type=p.data_type,unit=p.unit); db.add(t); db.commit(); db.refresh(t)
    return {'id':t.id,'customer_id':t.customer_id,'gateway_id':t.gateway_id,'name':t.name,'topic':t.topic,'last_value':t.last_value,'quality':t.quality}

@app.get('/api/tags')
def tags(customer_id:Optional[int]=None,db:Session=Depends(db_dep),user:User=Depends(current_user)):
    q=db.query(Tag)
    if user.role!='admin': q=q.filter(Tag.customer_id==user.customer_id)
    elif customer_id: q=q.filter(Tag.customer_id==customer_id)
    return [{'id':t.id,'customer_id':t.customer_id,'gateway_id':t.gateway_id,'name':t.name,'topic':t.topic,'data_type':t.data_type,'unit':t.unit,'value':t.last_value,'quality':t.quality,'last_seen':t.last_seen.isoformat() if t.last_seen else None} for t in q.all()]

@app.post('/api/telemetry/ingest')
def ingest(p:TelemetryIn,db:Session=Depends(db_dep),user:User=Depends(admin_only)):
    t=db.query(Tag).filter_by(topic=p.topic.strip('/')).first()
    if not t: raise HTTPException(404,'Topic is not mapped to a tag')
    payload=p.payload; value=payload.get('value',payload)
    t.last_value=json.dumps(value) if isinstance(value,(dict,list)) else str(value)
    t.quality=str(payload.get('quality','good')) if isinstance(payload,dict) else 'good'
    t.last_seen=datetime.utcnow(); db.commit()
    return {'accepted':True,'tag_id':t.id}

def dash_dict(d):
    return {'id':d.id,'customer_id':d.customer_id,'title':d.title,'published':d.published,'enabled':bool(d.enabled if d.enabled is not None else True),'widgets':json.loads(d.layout_json or '[]'),'updated_at':d.updated_at.isoformat() if d.updated_at else None}

def clean_widgets(db,customer_id:int,widgets:list):
    out=[]
    for w in widgets[:60]:
        if not isinstance(w,dict): raise HTTPException(400,'Invalid widget')
        wtype=w.get('type','value')
        if wtype not in WIDGET_TYPES: raise HTTPException(400,f'Unknown widget type: {wtype}')
        tid=w.get('topic_id')
        if tid is not None and not db.query(MQTTTopic).filter_by(id=tid,customer_id=customer_id).first(): raise HTTPException(400,'Widget topic does not belong to selected customer')
        tag_id=w.get('tag_id')
        if tag_id and not db.query(Tag).filter_by(id=tag_id,customer_id=customer_id).first(): raise HTTPException(400,'Widget tag does not belong to selected customer')
        out.append(w)
    return out

@app.get('/api/dashboards')
def dashboards(customer_id:Optional[int]=None,db:Session=Depends(db_dep),user:User=Depends(current_user)):
    q=db.query(Dashboard)
    if user.role!='admin': q=q.filter(Dashboard.customer_id==user.customer_id,Dashboard.published==True,Dashboard.enabled==True)
    elif customer_id: q=q.filter(Dashboard.customer_id==customer_id)
    return [dash_dict(d) for d in q.order_by(Dashboard.id).all()]

@app.post('/api/dashboards',status_code=201)
def save_dashboard(p:DashboardIn,db:Session=Depends(db_dep),user:User=Depends(admin_only)):
    if not db.get(Customer,p.customer_id): raise HTTPException(404,'Customer not found')
    widgets=clean_widgets(db,p.customer_id,p.widgets)
    d=Dashboard(customer_id=p.customer_id,title=p.title.strip(),published=p.published,enabled=p.enabled,layout_json=json.dumps(widgets)); db.add(d); db.commit(); db.refresh(d)
    return dash_dict(d)

@app.patch('/api/dashboards/{did}')
def update_dashboard(did:int,p:DashboardUpdate,db:Session=Depends(db_dep),user:User=Depends(admin_only)):
    d=db.get(Dashboard,did)
    if not d: raise HTTPException(404,'Dashboard not found')
    if p.title is not None: d.title=p.title.strip()
    if p.published is not None: d.published=p.published
    if p.enabled is not None: d.enabled=p.enabled
    if p.widgets is not None: d.layout_json=json.dumps(clean_widgets(db,d.customer_id,p.widgets))
    db.commit(); db.refresh(d); return dash_dict(d)

@app.delete('/api/dashboards/{did}')
def delete_dashboard(did:int,db:Session=Depends(db_dep),user:User=Depends(admin_only)):
    d=db.get(Dashboard,did)
    if not d: raise HTTPException(404,'Dashboard not found')
    db.delete(d); db.commit(); return {'deleted':True,'id':did}

@app.patch('/api/dashboards/{did}/publish')
def publish_dashboard(did:int,published:bool,db:Session=Depends(db_dep),user:User=Depends(admin_only)):
    d=db.get(Dashboard,did)
    if not d: raise HTTPException(404,'Dashboard not found')
    d.published=published; db.commit(); return {'id':d.id,'published':d.published}

@app.get('/api/telemetry/latest')
def latest(customer_id:Optional[int]=None,db:Session=Depends(db_dep),user:User=Depends(current_user)):
    q=db.query(Tag)
    if user.role!='admin': q=q.filter(Tag.customer_id==user.customer_id)
    elif customer_id: q=q.filter(Tag.customer_id==customer_id)
    return [{'tag_id':t.id,'name':t.name,'topic':t.topic,'gateway_id':t.gateway_id,'value':t.last_value,'unit':t.unit,'quality':t.quality,'last_seen':t.last_seen.isoformat() if t.last_seen else None} for t in q.all()]

@app.get('/api/overview')
def overview(db:Session=Depends(db_dep),user:User=Depends(admin_only)):
    gateways=db.query(Gateway).all()
    online=sum(1 for g in gateways if gateway_is_online(g))
    return {'customers':db.query(Customer).count(),'active_customers':db.query(Customer).filter_by(status='active').count(),'gateways':len(gateways),'connected_gateways':sum(1 for g in gateways if g.connection_state=='connected'),'online_gateways':online,'offline_gateways':len(gateways)-online,'tags':db.query(Tag).count(),'topics':db.query(MQTTTopic).count(),'messages_received':db.query(MQTTMessage).count(),'dashboards':db.query(Dashboard).count()}

def prune_topic_log(d, gateway_id:int, topic:str):
    """Keep only the newest MESSAGE_LOG_LIMIT messages for this topic; older ones are deleted automatically."""
    keep=[r[0] for r in d.query(MQTTMessage.id).filter_by(gateway_id=gateway_id,topic=topic).order_by(MQTTMessage.id.desc()).limit(MESSAGE_LOG_LIMIT).all()]
    if keep: d.query(MQTTMessage).filter(MQTTMessage.gateway_id==gateway_id,MQTTMessage.topic==topic,MQTTMessage.id.notin_(keep)).delete(synchronize_session=False)

# MQTT worker: one subscriber per enabled gateway. Topics are auto-discovered; no manual Tag setup required.
_mqtt_clients={}
_mqtt_starting=set()
_mqtt_lock=threading.RLock()

def start_mqtt_gateway(gateway_id:int):
    with _mqtt_lock:
        if gateway_id in _mqtt_clients or gateway_id in _mqtt_starting: return
        _mqtt_starting.add(gateway_id)
    db=None
    try:
        import paho.mqtt.client as mqtt
        db=SessionLocal(); g=db.get(Gateway,gateway_id)
        if not g or not g.enabled: return
        host,port,base_topic,client_id,username,password,tls=(g.broker_host,g.broker_port,g.base_topic,g.client_id,g.username,decrypt_secret(g.password_enc),g.tls)
        online_topics=online_topic_list(g)
        db.close(); db=None
        client=mqtt.Client(mqtt.CallbackAPIVersion.VERSION2,client_id=client_id or f'ms-cloud-{gateway_id}')
        if username: client.username_pw_set(username,password)
        if tls: client.tls_set()
        def on_connect(client,userdata,flags,reason_code,properties):
            d=SessionLocal()
            try:
                gg=d.get(Gateway,gateway_id)
                if gg: gg.connection_state='connected'; gg.last_error=None; d.commit()
            finally: d.close()
            filters=[t if t.endswith('#') else t+'/#' for t in split_topics(base_topic)] or ['#']
            # Online topic may live outside the base topics; subscribe to it too (only if not already covered, to avoid duplicate delivery).
            for ot in online_topics:
                if not any(topic_matches(f,ot.rstrip('#').strip('/') or '#') for f in filters): filters.append(ot if ot.endswith('#') else ot+'/#')
            client.subscribe([(f,0) for f in filters])
        def on_disconnect(client,userdata,disconnect_flags,reason_code,properties):
            d=SessionLocal()
            try:
                gg=d.get(Gateway,gateway_id)
                if gg and gg.enabled: gg.connection_state='disconnected'; gg.last_error=str(reason_code); d.commit()
            finally: d.close()
        def on_message(client,userdata,msg):
            d=SessionLocal()
            try:
                topic=msg.topic.strip('/')
                if not topic: return
                raw=msg.payload.decode('utf-8',errors='replace')
                try: parsed=json.loads(raw)
                except Exception: parsed=raw
                gw=d.get(Gateway,gateway_id)
                if not gw: return
                point=d.query(MQTTTopic).filter_by(gateway_id=gateway_id,topic=topic).first()
                if not point:
                    point=MQTTTopic(customer_id=gw.customer_id,gateway_id=gateway_id,name=topic.rsplit('/',1)[-1] or topic,topic=topic)
                    d.add(point); d.flush()
                value=parsed.get('value',parsed) if isinstance(parsed,dict) else parsed
                value_text=json.dumps(value,ensure_ascii=False) if isinstance(value,(dict,list)) else str(value)
                quality=str(parsed.get('quality','good')) if isinstance(parsed,dict) else 'good'
                point.last_value=value_text; point.quality=quality; point.last_seen=datetime.utcnow(); point.message_count=(point.message_count or 0)+1
                # Keep pre-existing manual Tag mappings current without requiring new Tag records.
                legacy=d.query(Tag).filter_by(gateway_id=gateway_id,topic=topic).first()
                if legacy: legacy.last_value=value_text; legacy.quality=quality; legacy.last_seen=datetime.utcnow()
                gw.last_message_at=datetime.utcnow(); gw.messages_received=(gw.messages_received or 0)+1
                if any(topic_matches(ot,topic) for ot in online_topics):
                    # Fresh message on the online topic = alive, unless its payload itself says OFFLINE/stopped/false/0.
                    gw.last_online_at=gw.last_message_at if payload_says_online(parsed) else None
                d.add(MQTTMessage(customer_id=gw.customer_id,gateway_id=gateway_id,topic=topic,payload=raw[:4000],qos=int(msg.qos),retain=bool(msg.retain)))
                d.flush()
                prune_topic_log(d,gateway_id,topic)
                d.commit()
            except Exception:
                d.rollback()
            finally: d.close()
        client.on_connect=on_connect; client.on_disconnect=on_disconnect; client.on_message=on_message
        client.connect(host,port,keepalive=60); client.loop_start()
        with _mqtt_lock:
            if gateway_id in _mqtt_starting: _mqtt_clients[gateway_id]=client
            else:
                client.disconnect(); client.loop_stop(); return
    except Exception as e:
        d=SessionLocal()
        try:
            g=d.get(Gateway,gateway_id)
            if g: g.connection_state='error'; g.last_error=str(e)[:1000]; d.commit()
        finally: d.close()
    finally:
        with _mqtt_lock: _mqtt_starting.discard(gateway_id)

@app.post('/api/gateways/{gateway_id}/connect')
def connect_gateway(gateway_id:int,db:Session=Depends(db_dep),user:User=Depends(admin_only)):
    g=db.get(Gateway,gateway_id)
    if not g: raise HTTPException(404,'Gateway not found')
    with _mqtt_lock:
        if gateway_id in _mqtt_clients or gateway_id in _mqtt_starting: return {'status':'already_started'}
    g.enabled=True; g.connection_state='connecting'; db.commit()
    threading.Thread(target=start_mqtt_gateway,args=(gateway_id,),daemon=True).start()
    return {'status':'connecting','gateway_id':gateway_id}

@app.post('/api/gateways/{gateway_id}/disconnect')
def disconnect_gateway(gateway_id:int,db:Session=Depends(db_dep),user:User=Depends(admin_only)):
    g=db.get(Gateway,gateway_id)
    if not g: raise HTTPException(404,'Gateway not found')
    with _mqtt_lock:
        _mqtt_starting.discard(gateway_id)
        client=_mqtt_clients.pop(gateway_id,None)
    if client:
        try: client.disconnect(); client.loop_stop()
        except Exception: pass
    g.enabled=False; g.connection_state='disconnected'; db.commit()
    return {'status':'disconnected'}


@app.get('/api/mqtt/topics')
def mqtt_topics(customer_id:Optional[int]=None,db:Session=Depends(db_dep),user:User=Depends(current_user)):
    q=db.query(MQTTTopic)
    if user.role!='admin': q=q.filter(MQTTTopic.customer_id==user.customer_id)
    elif customer_id: q=q.filter(MQTTTopic.customer_id==customer_id)
    now=datetime.utcnow()
    gws={g.id:g for g in db.query(Gateway).all()}
    def online_of(gid): return bool(gws.get(gid) and gateway_is_online(gws[gid],now))
    rows=[]
    for t in q.order_by(MQTTTopic.id.desc()).all():
        online=online_of(t.gateway_id)
        rows.append({'id':t.id,'customer_id':t.customer_id,'gateway_id':t.gateway_id,'name':t.name,'topic':t.topic,'value':t.last_value,'live_value':t.last_value if online else offline_value(t.last_value),'plc_status':'ONLINE' if online else 'OFFLINE','quality':t.quality if online else 'offline','last_seen':t.last_seen.isoformat() if t.last_seen else None,'message_count':t.message_count})
    # Include legacy manually configured mappings that have not yet been auto-discovered.
    legacy=db.query(Tag)
    if user.role!='admin': legacy=legacy.filter(Tag.customer_id==user.customer_id)
    elif customer_id: legacy=legacy.filter(Tag.customer_id==customer_id)
    known={(r['gateway_id'],r['topic']) for r in rows}
    for t in legacy.all():
        if (t.gateway_id,t.topic) not in known:
            online=online_of(t.gateway_id)
            rows.append({'id':-t.id,'customer_id':t.customer_id,'gateway_id':t.gateway_id,'name':t.name,'topic':t.topic,'value':t.last_value,'live_value':t.last_value if online else offline_value(t.last_value),'plc_status':'ONLINE' if online else 'OFFLINE','quality':t.quality,'last_seen':t.last_seen.isoformat() if t.last_seen else None,'message_count':0})
    return rows

@app.get('/api/mqtt/messages')
def mqtt_messages(customer_id:Optional[int]=None,gateway_id:Optional[int]=None,topic:Optional[str]=None,limit:int=100,db:Session=Depends(db_dep),user:User=Depends(current_user)):
    limit=max(1,min(limit,500))
    q=db.query(MQTTMessage)
    if user.role!='admin': q=q.filter(MQTTMessage.customer_id==user.customer_id)
    elif customer_id: q=q.filter(MQTTMessage.customer_id==customer_id)
    if gateway_id: q=q.filter(MQTTMessage.gateway_id==gateway_id)
    if topic: q=q.filter(MQTTMessage.topic==topic)
    rows=q.order_by(MQTTMessage.id.desc()).limit(limit).all()
    return [{'id':m.id,'customer_id':m.customer_id,'gateway_id':m.gateway_id,'topic':m.topic,'payload':m.payload,'qos':m.qos,'retain':m.retain,'received_at':m.received_at.isoformat()} for m in rows]

@app.get('/api/mqtt/status')
def mqtt_status(db:Session=Depends(db_dep),user:User=Depends(current_user)):
    q=db.query(Gateway)
    if user.role!='admin': q=q.filter(Gateway.customer_id==user.customer_id)
    rows=q.all()
    online=sum(1 for g in rows if gateway_is_online(g))
    return {'gateways':len(rows),'connected':sum(1 for g in rows if g.connection_state=='connected'),'online':online,'offline':len(rows)-online,'timeout_seconds':PLC_DATA_TIMEOUT_SECONDS,'messages_received':sum(g.messages_received or 0 for g in rows),'topics':q.session.query(MQTTTopic).filter(MQTTTopic.customer_id.in_([g.customer_id for g in rows])).count() if rows else 0}


@app.on_event('startup')
def restore_enabled_mqtt_workers():
    db=SessionLocal()
    try:
        # One-time housekeeping: trim history written by older versions down to the per-topic limit.
        try:
            db.execute(text('DELETE FROM mqtt_messages WHERE id IN (SELECT id FROM (SELECT id, ROW_NUMBER() OVER (PARTITION BY gateway_id, topic ORDER BY id DESC) AS rn FROM mqtt_messages) WHERE rn > :n)'),{'n':MESSAGE_LOG_LIMIT}); db.commit()
        except Exception: db.rollback()
        ids=[g.id for g in db.query(Gateway).filter_by(enabled=True).all()]
    finally: db.close()
    for gateway_id in ids:
        threading.Thread(target=start_mqtt_gateway,args=(gateway_id,),daemon=True).start()


# ---- Website: serve the exported Next.js files (Admin at /, Client at /portal). Must stay LAST so /api/* and /health win. ----
from pathlib import Path
from fastapi.staticfiles import StaticFiles
_STATIC = Path(os.getenv('STATIC_DIR') or (Path(__file__).resolve().parent.parent / 'static'))
if (_STATIC / 'index.html').exists():
    app.mount('/', StaticFiles(directory=str(_STATIC), html=True), name='website')
