from __future__ import annotations
import os
import time
import threading
from datetime import datetime, timedelta
from typing import Dict, Optional, Any

from flask import Flask, request, jsonify, g
from flask_cors import CORS
from flask_mysqldb import MySQL
from flask_socketio import SocketIO, join_room, leave_room, emit
from itsdangerous import URLSafeTimedSerializer, BadSignature, SignatureExpired
from werkzeug.security import generate_password_hash, check_password_hash

# --------------------------- App & Config ---------------------------
app = Flask(__name__)
CORS(app)

app.config['SECRET_KEY'] = os.getenv('SECRET_KEY', 'abcdefghijklmnopqrstuvwxyz')
app.config['MYSQL_HOST'] = os.getenv('DB_HOST', '127.0.0.1')
app.config['MYSQL_USER'] = os.getenv('DB_USER', 'root')
app.config['MYSQL_PASSWORD'] = os.getenv('DB_PASSWORD', '1by23ai138')
app.config['MYSQL_DB'] = os.getenv('DB_NAME', 'ipl_auction')
app.config['MYSQL_CURSORCLASS'] = 'DictCursor'

mysql = MySQL(app)
sio = SocketIO(app, cors_allowed_origins='*', async_mode='threading')
serializer = URLSafeTimedSerializer(app.config['SECRET_KEY'])

# --------------------------- Helpers ---------------------------

def db():
    return mysql.connection


def query(sql, params=None, commit=False):
    cur = db().cursor()
    cur.execute(sql, params or ())
    if commit:
        db().commit()
        lastrowid = cur.lastrowid
        cur.close()
        return lastrowid
    rows = cur.fetchall()
    cur.close()
    return rows


def one(sql, params=None):
    rows = query(sql, params)
    return rows[0] if rows else None


def sign_token(payload: dict, expires_in_seconds: int = 86400) -> str:
    # Store role and user_id; expiry validated on load
    payload = dict(payload)
    payload['exp'] = int(time.time()) + expires_in_seconds
    return serializer.dumps(payload)


def verify_token(token: str) -> Optional[dict]:
    try:
        payload = serializer.loads(token, max_age=7 * 24 * 3600)
        if payload.get('exp', 0) < int(time.time()):
            return None
        return payload
    except (BadSignature, SignatureExpired):
        return None


# --------------------------- Auth Decorators ---------------------------

def require_auth(role: Optional[str] = None):
    def decorator(fn):
        def wrapper(*args, **kwargs):
            token = request.headers.get('Authorization', '').replace('Bearer ', '')
            payload = verify_token(token)
            if not payload:
                return jsonify({'error': 'Unauthorized'}), 401
            g.user = payload  # {'user_id':..., 'role': 'admin'|'user', 'username': ...}
            if role and g.user.get('role') != role:
                return jsonify({'error': 'Forbidden'}), 403
            return fn(*args, **kwargs)
        wrapper.__name__ = fn.__name__
        return wrapper
    return decorator


# --------------------------- Schema ---------------------------
SCHEMA_SQL = r"""
CREATE TABLE IF NOT EXISTS Users (
  id INT AUTO_INCREMENT PRIMARY KEY,
  username VARCHAR(64) NOT NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  role ENUM('admin','user') NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS Rooms (
  id INT AUTO_INCREMENT PRIMARY KEY,
  code VARCHAR(12) NOT NULL UNIQUE,
  created_by INT NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (created_by) REFERENCES Users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS Teams (
  id INT AUTO_INCREMENT PRIMARY KEY,
  room_id INT NOT NULL,
  team_name VARCHAR(64) NOT NULL,
  budget DECIMAL(10,2) NOT NULL DEFAULT 12000.00, -- store in lakhs to avoid float; 120 cr = 12000 lakhs
  owner_user_id INT DEFAULT NULL,
  UNIQUE KEY uniq_room_team (room_id, team_name),
  FOREIGN KEY (room_id) REFERENCES Rooms(id),
  FOREIGN KEY (owner_user_id) REFERENCES Users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS RoomParticipants (
  id INT AUTO_INCREMENT PRIMARY KEY,
  room_id INT NOT NULL,
  user_id INT NOT NULL,
  role_in_room ENUM('auctioneer','owner') NOT NULL,
  team_id INT DEFAULT NULL,
  UNIQUE KEY uniq_room_user (room_id, user_id),
  FOREIGN KEY (room_id) REFERENCES Rooms(id),
  FOREIGN KEY (user_id) REFERENCES Users(id),
  FOREIGN KEY (team_id) REFERENCES Teams(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS Players (
  id INT AUTO_INCREMENT PRIMARY KEY,
  room_id INT NOT NULL,
  name VARCHAR(100) NOT NULL,
  base_price DECIMAL(10,2) NOT NULL,
  role ENUM('Batsman','Bowler','All-rounder','WK') NOT NULL,
  nationality ENUM('Indian','Foreign') NOT NULL,
  UNIQUE KEY uniq_room_player (room_id, name),
  FOREIGN KEY (room_id) REFERENCES Rooms(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS Bids (
  id INT AUTO_INCREMENT PRIMARY KEY,
  room_id INT NOT NULL,
  player_id INT NOT NULL,
  team_id INT NOT NULL,
  user_id INT NOT NULL,
  amount DECIMAL(10,2) NOT NULL,
  sold_status DECIMAL(10,2) DEFAULT NULL, -- NULL during auction; 0 for unsold; >0 sold price
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (room_id) REFERENCES Rooms(id),
  FOREIGN KEY (player_id) REFERENCES Players(id),
  FOREIGN KEY (team_id) REFERENCES Teams(id),
  FOREIGN KEY (user_id) REFERENCES Users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS Sold (
  id INT AUTO_INCREMENT PRIMARY KEY,
  room_id INT NOT NULL,
  player_id INT NOT NULL,
  team_id INT NOT NULL,
  sold_price DECIMAL(10,2) NOT NULL,
  sold_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (room_id) REFERENCES Rooms(id),
  FOREIGN KEY (player_id) REFERENCES Players(id),
  FOREIGN KEY (team_id) REFERENCES Teams(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS Squad (
  id INT AUTO_INCREMENT PRIMARY KEY,
  room_id INT NOT NULL,
  team_id INT NOT NULL,
  player_id INT NOT NULL,
  price DECIMAL(10,2) NOT NULL,
  role ENUM('Batsman','Bowler','All-rounder','WK') NOT NULL,
  nationality ENUM('Indian','Foreign') NOT NULL,
  FOREIGN KEY (room_id) REFERENCES Rooms(id),
  FOREIGN KEY (team_id) REFERENCES Teams(id),
  FOREIGN KEY (player_id) REFERENCES Players(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
"""

FIXED_TEAM_NAMES = [
    'Chennai Super Kings', 'Mumbai Indians', 'Royal Challengers Bengaluru',
    'Kolkata Knight Riders', 'Rajasthan Royals', 'Punjab Kings',
    'Sunrisers Hyderabad', 'Delhi Capitals', 'Gujarat Titans', 'Lucknow Super Giants'
]


def create_tables():
    cur = db().cursor()
    for statement in [s.strip() for s in SCHEMA_SQL.split(';') if s.strip()]:
        cur.execute(statement)
    db().commit()
    cur.close()


@app.before_first_request
def init():
    create_tables()


# --------------------------- Utility: Rooms & Teams ---------------------------
import random
import string

def generate_room_code(length: int = 6) -> str:
    code = ''.join(random.choices(string.ascii_uppercase + string.digits, k=length))
    # ensure unique
    while one("SELECT id FROM Rooms WHERE code=%s", (code,)):
        code = ''.join(random.choices(string.ascii_uppercase + string.digits, k=length))
    return code


def bootstrap_room_teams(room_id: int):
    for name in FIXED_TEAM_NAMES:
        query("INSERT INTO Teams (room_id, team_name, budget) VALUES (%s, %s, %s)",
              (room_id, name, 12000.00), commit=True)


# --------------------------- Users ---------------------------
@app.post('/register')
def register():
    data = request.json or {}
    username = data.get('username', '').strip()
    password = data.get('password', '')
    role = data.get('role', 'user')
    if role not in ('admin','user'):
        return jsonify({'error': 'Invalid role'}), 400
    if not username or not password:
        return jsonify({'error': 'Missing fields'}), 400
    if one('SELECT id FROM Users WHERE username=%s', (username,)):
        return jsonify({'error': 'Username exists'}), 409
    pw = generate_password_hash(password)
    uid = query('INSERT INTO Users (username, password_hash, role) VALUES (%s,%s,%s)',
                (username, pw, role), commit=True)
    return jsonify({'id': uid, 'username': username, 'role': role})


@app.post('/login')
def login():
    data = request.json or {}
    username = data.get('username', '')
    password = data.get('password', '')
    user = one('SELECT * FROM Users WHERE username=%s', (username,))
    if not user or not check_password_hash(user['password_hash'], password):
        return jsonify({'error': 'Invalid credentials'}), 401
    token = sign_token({'user_id': user['id'], 'username': user['username'], 'role': user['role']})
    return jsonify({'token': token, 'role': user['role']})


@app.get('/users')
@require_auth(role='admin')
def list_users():
    rows = query('SELECT id, username, role FROM Users')
    return jsonify(rows)


# --------------------------- Rooms ---------------------------
@app.post('/rooms')
@require_auth(role='admin')
def create_room():
    # only admins can create rooms; also assign creator as auctioneer participant
    code = generate_room_code()
    room_id = query('INSERT INTO Rooms (code, created_by) VALUES (%s,%s)', (code, g.user['user_id']), commit=True)
    bootstrap_room_teams(room_id)
    # add creator as auctioneer if less than 2
    existing_auctioneers = one('SELECT COUNT(*) AS c FROM RoomParticipants WHERE room_id=%s AND role_in_room="auctioneer"', (room_id,))
    if existing_auctioneers['c'] < 2:
        query('INSERT INTO RoomParticipants (room_id, user_id, role_in_room) VALUES (%s,%s,%s)',
              (room_id, g.user['user_id'], 'auctioneer'), commit=True)
    return jsonify({'room_id': room_id, 'code': code})


@app.get('/rooms')
@require_auth()
def list_rooms():
    rows = query('SELECT id, code, created_by, created_at FROM Rooms ORDER BY id DESC')
    return jsonify(rows)


@app.post('/rooms/join')
@require_auth()
def join_room_rest():
    data = request.json or {}
    code = data.get('code')
    role_in_room = data.get('as', 'owner')  # 'auctioneer' or 'owner'
    room = one('SELECT * FROM Rooms WHERE code=%s', (code,))
    if not room:
        return jsonify({'error': 'Invalid room code'}), 404
    room_id = room['id']
    # capacity: 10 owners + 2 auctioneers = 12
    counts = one('''SELECT
        SUM(role_in_room='owner') AS owners,
        SUM(role_in_room='auctioneer') AS auctioneers
        FROM RoomParticipants WHERE room_id=%s''', (room_id,)) or {'owners':0,'auctioneers':0}
    owners = int(counts['owners'] or 0)
    auctioneers = int(counts['auctioneers'] or 0)
    if role_in_room == 'owner' and owners >= 10:
        return jsonify({'error': 'Room full for owners'}), 403
    if role_in_room == 'auctioneer' and auctioneers >= 2:
        return jsonify({'error': 'Room full for auctioneers'}), 403
    # upsert participant
    exists = one('SELECT id FROM RoomParticipants WHERE room_id=%s AND user_id=%s', (room_id, g.user['user_id']))
    if exists:
        query('UPDATE RoomParticipants SET role_in_room=%s WHERE id=%s', (role_in_room, exists['id']), commit=True)
    else:
        query('INSERT INTO RoomParticipants (room_id, user_id, role_in_room) VALUES (%s,%s,%s)',
              (room_id, g.user['user_id'], role_in_room), commit=True)
    return jsonify({'room_id': room_id, 'as': role_in_room})


@app.post('/rooms/select_team')
@require_auth()
def select_team():
    data = request.json or {}
    room_id = data.get('room_id')
    team_name = data.get('team_name')
    # ensure participant is owner in this room
    rp = one('SELECT * FROM RoomParticipants WHERE room_id=%s AND user_id=%s AND role_in_room="owner"',
             (room_id, g.user['user_id']))
    if not rp:
        return jsonify({'error': 'Join room as owner first'}), 400
    team = one('SELECT * FROM Teams WHERE room_id=%s AND team_name=%s', (room_id, team_name))
    if not team:
        return jsonify({'error': 'Invalid team'}), 404
    if team['owner_user_id'] and team['owner_user_id'] != g.user['user_id']:
        return jsonify({'error': 'Team already taken'}), 409
    # assign
    query('UPDATE Teams SET owner_user_id=%s WHERE id=%s', (g.user['user_id'], team['id']), commit=True)
    query('UPDATE RoomParticipants SET team_id=%s WHERE id=%s', (team['id'], rp['id']), commit=True)
    return jsonify({'team_id': team['id'], 'team_name': team['team_name']})


# --------------------------- Teams ---------------------------
@app.get('/teams/<int:team_id>')
@require_auth()
def get_team(team_id):
    team = one('SELECT id, room_id, team_name, budget, owner_user_id FROM Teams WHERE id=%s', (team_id,))
    if not team:
        return jsonify({'error': 'Not found'}), 404
    return jsonify(team)


@app.put('/teams/<int:team_id>/budget')
@require_auth()
def update_budget(team_id):
    # Typically called by server logic on sale; kept open but requires owner or admin
    data = request.json or {}
    new_budget = data.get('budget')
    team = one('SELECT * FROM Teams WHERE id=%s', (team_id,))
    if not team:
        return jsonify({'error': 'Not found'}), 404
    if g.user['role'] != 'admin' and team['owner_user_id'] != g.user['user_id']:
        return jsonify({'error': 'Forbidden'}), 403
    query('UPDATE Teams SET budget=%s WHERE id=%s', (new_budget, team_id), commit=True)
    return jsonify({'team_id': team_id, 'budget': float(new_budget)})


# --------------------------- Players ---------------------------
@app.post('/players')
@require_auth(role='admin')
def add_player():
    data = request.json or {}
    room_id = data.get('room_id')
    name = data.get('name')
    base_price = float(data.get('base_price', 0))
    role = data.get('role')
    nationality = data.get('nationality')
    if role not in ('Batsman','Bowler','All-rounder','WK') or nationality not in ('Indian','Foreign'):
        return jsonify({'error': 'Invalid role or nationality'}), 400
    pid = query('INSERT INTO Players (room_id, name, base_price, role, nationality) VALUES (%s,%s,%s,%s,%s)',
                (room_id, name, base_price, role, nationality), commit=True)
    return jsonify({'player_id': pid})


@app.get('/players')
@require_auth()
def list_players():
    room_id = request.args.get('room_id', type=int)
    rows = query('SELECT p.* FROM Players p WHERE p.room_id=%s', (room_id,))
    return jsonify(rows)


@app.delete('/players/<int:player_id>')
@require_auth(role='admin')
def delete_player(player_id):
    query('DELETE FROM Players WHERE id=%s', (player_id,), commit=True)
    return jsonify({'deleted': player_id})


# --------------------------- Sold ---------------------------
@app.post('/sold')
@require_auth(role='admin')
def add_sold():
    data = request.json or {}
    room_id = data.get('room_id')
    player_id = data.get('player_id')
    team_id = data.get('team_id')
    sold_price = float(data.get('sold_price'))
    sid = query('INSERT INTO Sold (room_id, player_id, team_id, sold_price) VALUES (%s,%s,%s,%s)',
                (room_id, player_id, team_id, sold_price), commit=True)
    return jsonify({'sold_id': sid})


@app.get('/sold')
@require_auth()
def list_sold():
    room_id = request.args.get('room_id', type=int)
    rows = query('''SELECT s.*, t.team_name, p.name AS player_name FROM Sold s
                    JOIN Teams t ON t.id=s.team_id
                    JOIN Players p ON p.id=s.player_id
                    WHERE s.room_id=%s''', (room_id,))
    return jsonify(rows)


@app.get('/sold/<int:team_id>')
@require_auth()
def list_sold_for_team(team_id):
    rows = query('''SELECT s.*, p.name AS player_name FROM Sold s
                    JOIN Players p ON p.id=s.player_id
                    WHERE s.team_id=%s''', (team_id,))
    return jsonify(rows)


# --------------------------- Bids ---------------------------
@app.post('/bids')
@require_auth()
def place_bid_http():
    data = request.json or {}
    return jsonify(_place_bid_core(**data))


@app.get('/bids/<int:player_id>')
@require_auth()
def bid_history(player_id):
    rows = query('''SELECT b.*, t.team_name, u.username FROM Bids b
                    JOIN Teams t ON t.id=b.team_id
                    JOIN Users u ON u.id=b.user_id
                    WHERE b.player_id=%s ORDER BY b.id ASC''', (player_id,))
    return jsonify(rows)


@app.get('/bids')
@require_auth(role='admin')
def bids_all():
    room_id = request.args.get('room_id', type=int)
    rows = query('SELECT * FROM Bids WHERE room_id=%s ORDER BY created_at DESC', (room_id,))
    return jsonify(rows)


# --------------------------- Squad ---------------------------
@app.post('/squad')
@require_auth(role='admin')
def add_squad():
    data = request.json or {}
    room_id = data['room_id']
    team_id = data['team_id']
    player_id = data['player_id']
    price = float(data['price'])
    player = one('SELECT role, nationality FROM Players WHERE id=%s', (player_id,))
    if not player:
        return jsonify({'error': 'Player not found'}), 404
    sid = query('INSERT INTO Squad (room_id, team_id, player_id, price, role, nationality) VALUES (%s,%s,%s,%s,%s,%s)',
                (room_id, team_id, player_id, price, player['role'], player['nationality']), commit=True)
    return jsonify({'squad_id': sid})


@app.get('/squad/<int:team_id>')
@require_auth()
def get_squad(team_id):
    rows = query('''SELECT s.id, p.name, s.price, s.role, s.nationality FROM Squad s
                    JOIN Players p ON p.id=s.player_id
                    WHERE s.team_id=%s''', (team_id,))
    return jsonify(rows)


@app.delete('/squad/<int:team_id>/<int:player_id>')
@require_auth(role='admin')
def remove_from_squad(team_id, player_id):
    query('DELETE FROM Squad WHERE team_id=%s AND player_id=%s', (team_id, player_id), commit=True)
    return jsonify({'removed': player_id})


# --------------------------- Auction Engine (Real-time) ---------------------------
class AuctionState:
    def __init__(self, room_id: int):
        self.room_id = room_id
        self.lock = threading.Lock()
        self.active_player_id: Optional[int] = None
        self.ends_at: Optional[float] = None
        self.current_bid: float = 0.0
        self.current_team_id: Optional[int] = None
        self.base_price: float = 0.0
        self.timer_thread: Optional[threading.Thread] = None
        self.tick_interval = 0.25

    def start(self, player_id: int):
        with self.lock:
            if self.active_player_id is not None:
                raise ValueError('Auction already running')
            player = one('SELECT * FROM Players WHERE id=%s AND room_id=%s', (player_id, self.room_id))
            if not player:
                raise ValueError('Player not found in room')
            self.active_player_id = player_id
            self.base_price = float(player['base_price'])
            self.current_bid = self.base_price
            self.current_team_id = None
            self.ends_at = time.time() + 10.0  # 10 sec initial window
        sio.emit('auction_started', {
            'room_id': self.room_id,
            'player_id': player_id,
            'base_price': self.base_price,
            'ends_in': 10
        }, to=f'room_{self.room_id}')
        self._run_timer()

    def _run_timer(self):
        def loop():
            while True:
                with self.lock:
                    if self.active_player_id is None:
                        break
                    remaining = max(0.0, (self.ends_at or 0) - time.time())
                    payload = {
                        'room_id': self.room_id,
                        'player_id': self.active_player_id,
                        'remaining': round(remaining, 2),
                        'current_bid': float(self.current_bid),
                        'current_team_id': self.current_team_id,
                    }
                sio.emit('timer', payload, to=f'room_{self.room_id}')
                if remaining <= 0:
                    self.finish()
                    break
                time.sleep(self.tick_interval)
        self.timer_thread = threading.Thread(target=loop, daemon=True)
        self.timer_thread.start()

    def place_bid(self, team_id: int, user_id: int, increment: float):
        with self.lock:
            if self.active_player_id is None:
                raise ValueError('No active auction')
            # increment must be 0.5 or 1.0
            if increment not in (0.5, 1.0):
                raise ValueError('Increment must be 0.5 or 1.0')
            # budget check
            team = one('SELECT * FROM Teams WHERE id=%s AND room_id=%s', (team_id, self.room_id))
            if not team:
                raise ValueError('Invalid team')
            new_bid = round(float(self.current_bid) + increment, 2)
            if new_bid > float(team['budget']):
                raise ValueError('Insufficient budget')
            # record bid first-come wins
            bid_id = query('INSERT INTO Bids (room_id, player_id, team_id, user_id, amount) VALUES (%s,%s,%s,%s,%s)',
                           (self.room_id, self.active_player_id, team_id, user_id, new_bid), commit=True)
            self.current_bid = new_bid
            self.current_team_id = team_id
            # reset 5s timer
            self.ends_at = time.time() + 5.0
        sio.emit('bid_placed', {
            'room_id': self.room_id,
            'player_id': self.active_player_id,
            'current_bid': float(self.current_bid),
            'current_team_id': self.current_team_id
        }, to=f'room_{self.room_id}')
        return bid_id

    def finish(self):
        with self.lock:
            if self.active_player_id is None:
                return
            player_id = self.active_player_id
            sold = self.current_team_id is not None
            final_price = float(self.current_bid)
            winner_team_id = self.current_team_id
            # mark Bids.sold_status
            if not sold:
                # mark unsold (0) row
                query('INSERT INTO Bids (room_id, player_id, team_id, user_id, amount, sold_status) VALUES (%s,%s,%s,%s,%s,%s)',
                      (self.room_id, player_id, 0, 0, 0.0, 0.0), commit=True)
            else:
                # set sold_status on last bids of this player
                query('UPDATE Bids SET sold_status=%s WHERE room_id=%s AND player_id=%s AND amount=%s',
                      (final_price, self.room_id, player_id, final_price), commit=True)
                # persist Sold, Squad, update budget, remove player from pool
                player = one('SELECT role, nationality FROM Players WHERE id=%s', (player_id,))
                query('INSERT INTO Sold (room_id, player_id, team_id, sold_price) VALUES (%s,%s,%s,%s)',
                      (self.room_id, player_id, winner_team_id, final_price), commit=True)
                query('INSERT INTO Squad (room_id, team_id, player_id, price, role, nationality) VALUES (%s,%s,%s,%s,%s,%s)',
                      (self.room_id, winner_team_id, player_id, final_price, player['role'], player['nationality']), commit=True)
                # budget is stored in lakhs; price in lakhs (since base_price etc. are in lakhs)
                team = one('SELECT budget FROM Teams WHERE id=%s', (winner_team_id,))
                new_budget = round(float(team['budget']) - final_price, 2)
                query('UPDATE Teams SET budget=%s WHERE id=%s', (new_budget, winner_team_id), commit=True)
                query('DELETE FROM Players WHERE id=%s', (player_id,), commit=True)
            # reset state
            self.active_player_id = None
            self.ends_at = None
            self.current_bid = 0.0
            self.current_team_id = None
        sio.emit('auction_ended', {
            'room_id': self.room_id,
            'player_id': player_id,
            'sold': sold,
            'final_price': final_price if sold else 0.0,
            'winner_team_id': winner_team_id if sold else None
        }, to=f'room_{self.room_id}')


# room_id -> AuctionState
auctions: Dict[int, AuctionState] = {}


def get_auction(room_id: int) -> AuctionState:
    if room_id not in auctions:
        auctions[room_id] = AuctionState(room_id)
    return auctions[room_id]


# --------------------------- Socket.IO Events ---------------------------
@sio.on('join')
def sio_join(data):
    token = data.get('token', '')
    code = data.get('code')
    payload = verify_token(token)
    if not payload:
        emit('error', {'error': 'Unauthorized'})
        return
    room = one('SELECT * FROM Rooms WHERE code=%s', (code,))
    if not room:
        emit('error', {'error': 'Invalid room code'})
        return
    room_id = room['id']
    join_room(f'room_{room_id}')
    emit('joined', {'room_id': room_id, 'username': payload['username']})


@sio.on('start_auction')
def sio_start_auction(data):
    token = data.get('token', '')
    payload = verify_token(token)
    if not payload or payload.get('role') != 'admin':
        emit('error', {'error': 'Only admins can start auctions'})
        return
    room_id = int(data.get('room_id'))
    player_id = int(data.get('player_id'))
    # ensure sender is auctioneer in that room
    rp = one('SELECT * FROM RoomParticipants WHERE room_id=%s AND user_id=%s AND role_in_room="auctioneer"',
             (room_id, payload['user_id']))
    if not rp:
        emit('error', {'error': 'Not an auctioneer in this room'})
        return
    auction = get_auction(room_id)
    try:
        auction.start(player_id)
    except Exception as e:
        emit('error', {'error': str(e)})


@sio.on('place_bid')
def sio_place_bid(data):
    token = data.get('token', '')
    payload = verify_token(token)
    if not payload or payload.get('role') not in ('admin','user'):
        emit('error', {'error': 'Unauthorized'})
        return
    room_id = int(data.get('room_id'))
    team_id = int(data.get('team_id'))
    increment = float(data.get('increment'))
    # ensure participant is owner of that team
    team = one('SELECT * FROM Teams WHERE id=%s AND room_id=%s', (team_id, room_id))
    if not team or (team['owner_user_id'] != payload['user_id'] and payload.get('role') != 'admin'):
        emit('error', {'error': 'You do not control this team'})
        return
    auction = get_auction(room_id)
    try:
        bid_id = auction.place_bid(team_id, payload['user_id'], increment)
        emit('bid_ok', {'bid_id': bid_id})
    except Exception as e:
        emit('error', {'error': str(e)})


@sio.on('end_auction')
def sio_end_auction(data):
    token = data.get('token', '')
    payload = verify_token(token)
    if not payload or payload.get('role') != 'admin':
        emit('error', {'error': 'Only admins can end auctions'})
        return
    room_id = int(data.get('room_id'))
    # ensure sender is auctioneer in that room
    rp = one('SELECT * FROM RoomParticipants WHERE room_id=%s AND user_id=%s AND role_in_room="auctioneer"',
             (room_id, payload['user_id']))
    if not rp:
        emit('error', {'error': 'Not an auctioneer in this room'})
        return
    auction = get_auction(room_id)
    auction.finish()


# --------------------------- Core bid placement for HTTP ---------------------------
def _place_bid_core(room_id: int, team_id: int, increment: float):
    token = request.headers.get('Authorization', '').replace('Bearer ', '')
    payload = verify_token(token)
    if not payload:
        return {'error': 'Unauthorized'}
    auction = get_auction(int(room_id))
    try:
        bid_id = auction.place_bid(int(team_id), int(payload['user_id']), float(increment))
        return {'ok': True, 'bid_id': bid_id}
    except Exception as e:
        return {'error': str(e)}


# --------------------------- Run ---------------------------
if __name__ == '__main__':
    # For dev: socketio run
    sio.run(app, host='0.0.0.0', port=int(os.getenv('PORT', 5000)))
