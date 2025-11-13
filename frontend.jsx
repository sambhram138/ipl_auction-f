import React, { useState, useEffect, useRef } from 'react';
import { AlertCircle, Users, Trophy, Clock, TrendingUp, Upload, Plus, LogOut, ChevronRight } from 'lucide-react';

const API_BASE = 'http://localhost:5000';
const SOCKET_URL = 'http://localhost:5000';

// Socket.IO client implementation using native WebSocket
class SocketIOClient {
  constructor(url) {
    this.url = url;
    this.ws = null;
    this.eventHandlers = {};
    this.connected = false;
  }

  connect() {
    const wsUrl = this.url.replace('http://', 'ws://').replace('https://', 'wss://');
    this.ws = new WebSocket(`${wsUrl}/socket.io/?EIO=4&transport=websocket`);
    
    this.ws.onopen = () => {
      this.connected = true;
      console.log('Socket connected');
    };

    this.ws.onmessage = (event) => {
      try {
        const message = event.data;
        if (message.startsWith('42')) {
          const data = JSON.parse(message.slice(2));
          const eventName = data[0];
          const eventData = data[1];
          
          if (this.eventHandlers[eventName]) {
            this.eventHandlers[eventName].forEach(handler => handler(eventData));
          }
        }
      } catch (err) {
        console.error('Socket message parse error:', err);
      }
    };

    this.ws.onerror = (error) => {
      console.error('Socket error:', error);
    };

    this.ws.onclose = () => {
      this.connected = false;
      console.log('Socket disconnected');
    };
  }

  emit(eventName, data) {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      const message = `42${JSON.stringify([eventName, data])}`;
      this.ws.send(message);
    }
  }

  on(eventName, handler) {
    if (!this.eventHandlers[eventName]) {
      this.eventHandlers[eventName] = [];
    }
    this.eventHandlers[eventName].push(handler);
  }

  disconnect() {
    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }
  }
}

function createSocket(url) {
  const socket = new SocketIOClient(url);
  socket.connect();
  return socket;
}

// Utility functions
const formatCurrency = (amount) => `₹${amount.toFixed(2)}L`;

const api = {
  async call(endpoint, options = {}) {
    const token = localStorage.getItem('token');
    const headers = {
      'Content-Type': 'application/json',
      ...(token && { 'Authorization': `Bearer ${token}` }),
      ...options.headers
    };
    
    const response = await fetch(`${API_BASE}${endpoint}`, {
      ...options,
      headers
    });
    
    if (!response.ok) {
      const error = await response.json();
      throw new Error(error.error || 'Request failed');
    }
    
    return response.json();
  }
};

// Main App Component
export default function IPLAuctionApp() {
  const [isLoggedIn, setIsLoggedIn] = useState(false);
  const [userRole, setUserRole] = useState(null);
  const [view, setView] = useState('login');
  const [token, setToken] = useState(null);
  const [userData, setUserData] = useState(null);

  useEffect(() => {
    const savedToken = localStorage.getItem('token');
    const savedRole = localStorage.getItem('role');
    if (savedToken && savedRole) {
      setToken(savedToken);
      setUserRole(savedRole);
      setIsLoggedIn(true);
      setView(savedRole === 'admin' ? 'adminHome' : 'ownerHome');
    }
  }, []);

  const handleLogin = (token, role, username) => {
    localStorage.setItem('token', token);
    localStorage.setItem('role', role);
    setToken(token);
    setUserRole(role);
    setIsLoggedIn(true);
    setUserData({ username, role });
    setView(role === 'admin' ? 'adminHome' : 'ownerHome');
  };

  const handleLogout = () => {
    localStorage.removeItem('token');
    localStorage.removeItem('role');
    setToken(null);
    setUserRole(null);
    setIsLoggedIn(false);
    setUserData(null);
    setView('login');
  };

  if (!isLoggedIn) {
    return <LoginPage onLogin={handleLogin} />;
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-blue-900 via-purple-900 to-pink-900">
      <Header userData={userData} onLogout={handleLogout} />
      
      {userRole === 'admin' ? (
        <AdminDashboard view={view} setView={setView} />
      ) : (
        <OwnerDashboard view={view} setView={setView} />
      )}
    </div>
  );
}

// Header Component
function Header({ userData, onLogout }) {
  return (
    <header className="bg-black bg-opacity-30 backdrop-blur-md border-b border-white border-opacity-10">
      <div className="max-w-7xl mx-auto px-4 py-4 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <Trophy className="w-8 h-8 text-yellow-400" />
          <h1 className="text-2xl font-bold text-white">IPL Auction 2025</h1>
        </div>
        <div className="flex items-center gap-4">
          <div className="text-right">
            <p className="text-sm text-gray-300">{userData?.username}</p>
            <p className="text-xs text-yellow-400 uppercase">{userData?.role}</p>
          </div>
          <button
            onClick={onLogout}
            className="px-4 py-2 bg-red-600 hover:bg-red-700 text-white rounded-lg flex items-center gap-2 transition"
          >
            <LogOut className="w-4 h-4" />
            Logout
          </button>
        </div>
      </div>
    </header>
  );
}

// Login Page
function LoginPage({ onLogin }) {
  const [isRegister, setIsRegister] = useState(false);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState('user');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);

    try {
      if (isRegister) {
        await api.call('/register', {
          method: 'POST',
          body: JSON.stringify({ username, password, role })
        });
        setIsRegister(false);
        setError('Registration successful! Please login.');
      } else {
        const data = await api.call('/login', {
          method: 'POST',
          body: JSON.stringify({ username, password })
        });
        onLogin(data.token, data.role, username);
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-blue-900 via-purple-900 to-pink-900 flex items-center justify-center p-4">
      <div className="bg-white bg-opacity-10 backdrop-blur-lg rounded-2xl p-8 w-full max-w-md border border-white border-opacity-20 shadow-2xl">
        <div className="text-center mb-8">
          <Trophy className="w-16 h-16 text-yellow-400 mx-auto mb-4" />
          <h2 className="text-3xl font-bold text-white mb-2">IPL Auction Platform</h2>
          <p className="text-gray-300">{isRegister ? 'Create Account' : 'Sign In'}</p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-gray-200 mb-2">Username</label>
            <input
              type="text"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              className="w-full px-4 py-3 bg-white bg-opacity-20 border border-white border-opacity-30 rounded-lg text-white placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-yellow-400"
              required
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-200 mb-2">Password</label>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full px-4 py-3 bg-white bg-opacity-20 border border-white border-opacity-30 rounded-lg text-white placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-yellow-400"
              required
            />
          </div>

          {isRegister && (
            <div>
              <label className="block text-sm font-medium text-gray-200 mb-2">Role</label>
              <select
                value={role}
                onChange={(e) => setRole(e.target.value)}
                className="w-full px-4 py-3 bg-white bg-opacity-20 border border-white border-opacity-30 rounded-lg text-white focus:outline-none focus:ring-2 focus:ring-yellow-400"
              >
                <option value="user" className="bg-gray-800">Team Owner</option>
                <option value="admin" className="bg-gray-800">Admin</option>
              </select>
            </div>
          )}

          {error && (
            <div className="flex items-center gap-2 p-3 bg-red-500 bg-opacity-20 border border-red-500 rounded-lg">
              <AlertCircle className="w-5 h-5 text-red-300" />
              <p className="text-sm text-red-300">{error}</p>
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full py-3 bg-gradient-to-r from-yellow-400 to-orange-500 text-black font-bold rounded-lg hover:from-yellow-500 hover:to-orange-600 transition disabled:opacity-50"
          >
            {loading ? 'Processing...' : isRegister ? 'Register' : 'Login'}
          </button>
        </form>

        <div className="mt-6 text-center">
          <button
            onClick={() => setIsRegister(!isRegister)}
            className="text-yellow-400 hover:text-yellow-300 text-sm"
          >
            {isRegister ? 'Already have an account? Login' : 'Need an account? Register'}
          </button>
        </div>
      </div>
    </div>
  );
}

// Admin Dashboard
function AdminDashboard({ view, setView }) {
  const [roomData, setRoomData] = useState(null);

  return (
    <div className="max-w-7xl mx-auto px-4 py-8">
      {view === 'adminHome' && <AdminHome setView={setView} setRoomData={setRoomData} />}
      {view === 'createRoom' && <CreateRoomPage setView={setView} />}
      {view === 'addPlayers' && <AddPlayersPage roomData={roomData} setView={setView} />}
      {view === 'auctionController' && <AuctionController roomData={roomData} setView={setView} />}
    </div>
  );
}

// Admin Home
function AdminHome({ setView, setRoomData }) {
  const [rooms, setRooms] = useState([]);

  useEffect(() => {
    loadRooms();
  }, []);

  const loadRooms = async () => {
    try {
      const data = await api.call('/rooms');
      setRooms(data);
    } catch (err) {
      console.error(err);
    }
  };

  const menuItems = [
    { icon: Plus, label: 'Create New Room', action: 'createRoom', color: 'from-green-500 to-emerald-600' },
    { icon: Users, label: 'Add Players', action: 'addPlayers', color: 'from-blue-500 to-cyan-600' },
    { icon: Trophy, label: 'Auction Controller', action: 'auctionController', color: 'from-purple-500 to-pink-600' }
  ];

  return (
    <div className="space-y-8">
      <h2 className="text-3xl font-bold text-white">Admin Dashboard</h2>
      
      <div className="grid md:grid-cols-3 gap-6">
        {menuItems.map((item) => (
          <button
            key={item.action}
            onClick={() => setView(item.action)}
            className={`bg-gradient-to-br ${item.color} p-6 rounded-xl shadow-lg hover:scale-105 transition transform`}
          >
            <item.icon className="w-12 h-12 text-white mb-4" />
            <h3 className="text-xl font-bold text-white">{item.label}</h3>
          </button>
        ))}
      </div>

      <div className="bg-white bg-opacity-10 backdrop-blur-lg rounded-xl p-6 border border-white border-opacity-20">
        <h3 className="text-xl font-bold text-white mb-4">Recent Rooms</h3>
        <div className="space-y-3">
          {rooms.slice(0, 5).map((room) => (
            <div
              key={room.id}
              onClick={() => {
                setRoomData(room);
                setView('auctionController');
              }}
              className="flex items-center justify-between p-4 bg-white bg-opacity-5 rounded-lg hover:bg-opacity-10 cursor-pointer transition"
            >
              <div>
                <p className="text-white font-semibold">Room Code: {room.code}</p>
                <p className="text-gray-400 text-sm">ID: {room.id}</p>
              </div>
              <ChevronRight className="w-5 h-5 text-gray-400" />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

// Create Room Page
function CreateRoomPage({ setView }) {
  const [loading, setLoading] = useState(false);
  const [roomCode, setRoomCode] = useState('');
  const [error, setError] = useState('');

  const handleCreate = async () => {
    setLoading(true);
    setError('');
    try {
      const data = await api.call('/rooms', { method: 'POST' });
      setRoomCode(data.code);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="max-w-2xl mx-auto">
      <button
        onClick={() => setView('adminHome')}
        className="text-yellow-400 hover:text-yellow-300 mb-6 flex items-center gap-2"
      >
        ← Back to Dashboard
      </button>

      <div className="bg-white bg-opacity-10 backdrop-blur-lg rounded-xl p-8 border border-white border-opacity-20">
        <h2 className="text-2xl font-bold text-white mb-6">Create New Auction Room</h2>

        {!roomCode ? (
          <>
            <p className="text-gray-300 mb-6">
              This will create a new auction room with 10 IPL teams initialized with ₹120 Cr budget each.
            </p>

            {error && (
              <div className="mb-4 p-3 bg-red-500 bg-opacity-20 border border-red-500 rounded-lg text-red-300">
                {error}
              </div>
            )}

            <button
              onClick={handleCreate}
              disabled={loading}
              className="w-full py-3 bg-gradient-to-r from-green-500 to-emerald-600 text-white font-bold rounded-lg hover:from-green-600 hover:to-emerald-700 transition disabled:opacity-50"
            >
              {loading ? 'Creating...' : 'Create Room'}
            </button>
          </>
        ) : (
          <div className="text-center">
            <div className="mb-6 p-6 bg-green-500 bg-opacity-20 border-2 border-green-500 rounded-lg">
              <p className="text-gray-300 mb-2">Room Created Successfully!</p>
              <p className="text-4xl font-bold text-green-400 mb-2">{roomCode}</p>
              <p className="text-sm text-gray-400">Share this code with team owners</p>
            </div>

            <button
              onClick={() => setView('adminHome')}
              className="px-6 py-3 bg-blue-600 hover:bg-blue-700 text-white rounded-lg transition"
            >
              Back to Dashboard
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

// Add Players Page
function AddPlayersPage({ roomData, setView }) {
  const [rooms, setRooms] = useState([]);
  const [selectedRoom, setSelectedRoom] = useState(roomData?.id || '');
  const [name, setName] = useState('');
  const [basePrice, setBasePrice] = useState('');
  const [role, setRole] = useState('Batsman');
  const [nationality, setNationality] = useState('Indian');
  const [players, setPlayers] = useState([]);
  const [csvFile, setCsvFile] = useState(null);
  const [message, setMessage] = useState('');

  useEffect(() => {
    loadRooms();
  }, []);

  useEffect(() => {
    if (selectedRoom) {
      loadPlayers();
    }
  }, [selectedRoom]);

  const loadRooms = async () => {
    try {
      const data = await api.call('/rooms');
      setRooms(data);
    } catch (err) {
      console.error(err);
    }
  };

  const loadPlayers = async () => {
    try {
      const data = await api.call(`/players?room_id=${selectedRoom}`);
      setPlayers(data);
    } catch (err) {
      console.error(err);
    }
  };

  const handleAddPlayer = async (e) => {
    e.preventDefault();
    try {
      await api.call('/players', {
        method: 'POST',
        body: JSON.stringify({
          room_id: parseInt(selectedRoom),
          name,
          base_price: parseFloat(basePrice),
          role,
          nationality
        })
      });
      setMessage('Player added successfully!');
      setName('');
      setBasePrice('');
      loadPlayers();
      setTimeout(() => setMessage(''), 3000);
    } catch (err) {
      setMessage(err.message);
    }
  };

  const handleCSVUpload = async (e) => {
    e.preventDefault();
    if (!csvFile) return;

    const reader = new FileReader();
    reader.onload = async (event) => {
      const text = event.target.result;
      const lines = text.split('\n').filter(line => line.trim());
      const headers = lines[0].split(',').map(h => h.trim());

      for (let i = 1; i < lines.length; i++) {
        const values = lines[i].split(',').map(v => v.trim());
        if (values.length < 4) continue;

        try {
          await api.call('/players', {
            method: 'POST',
            body: JSON.stringify({
              room_id: parseInt(selectedRoom),
              name: values[0],
              base_price: parseFloat(values[1]),
              role: values[2],
              nationality: values[3]
            })
          });
        } catch (err) {
          console.error('Error adding player:', values[0], err);
        }
      }

      setMessage(`Uploaded ${lines.length - 1} players!`);
      setCsvFile(null);
      loadPlayers();
      setTimeout(() => setMessage(''), 3000);
    };
    reader.readAsText(csvFile);
  };

  return (
    <div>
      <button
        onClick={() => setView('adminHome')}
        className="text-yellow-400 hover:text-yellow-300 mb-6 flex items-center gap-2"
      >
        ← Back to Dashboard
      </button>

      <div className="grid lg:grid-cols-2 gap-6">
        {/* Add Player Form */}
        <div className="bg-white bg-opacity-10 backdrop-blur-lg rounded-xl p-6 border border-white border-opacity-20">
          <h2 className="text-2xl font-bold text-white mb-4">Add Player</h2>

          <form onSubmit={handleAddPlayer} className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-gray-200 mb-2">Select Room</label>
              <select
                value={selectedRoom}
                onChange={(e) => setSelectedRoom(e.target.value)}
                className="w-full px-4 py-2 bg-white bg-opacity-20 border border-white border-opacity-30 rounded-lg text-white"
                required
              >
                <option value="" className="bg-gray-800">Select a room</option>
                {rooms.map((room) => (
                  <option key={room.id} value={room.id} className="bg-gray-800">
                    Room {room.code} (ID: {room.id})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-200 mb-2">Player Name</label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full px-4 py-2 bg-white bg-opacity-20 border border-white border-opacity-30 rounded-lg text-white"
                required
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-200 mb-2">Base Price (Lakhs)</label>
              <input
                type="number"
                step="0.5"
                value={basePrice}
                onChange={(e) => setBasePrice(e.target.value)}
                className="w-full px-4 py-2 bg-white bg-opacity-20 border border-white border-opacity-30 rounded-lg text-white"
                required
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-200 mb-2">Role</label>
              <select
                value={role}
                onChange={(e) => setRole(e.target.value)}
                className="w-full px-4 py-2 bg-white bg-opacity-20 border border-white border-opacity-30 rounded-lg text-white"
              >
                <option value="Batsman" className="bg-gray-800">Batsman</option>
                <option value="Bowler" className="bg-gray-800">Bowler</option>
                <option value="All-rounder" className="bg-gray-800">All-rounder</option>
                <option value="WK" className="bg-gray-800">Wicket Keeper</option>
              </select>
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-200 mb-2">Nationality</label>
              <select
                value={nationality}
                onChange={(e) => setNationality(e.target.value)}
                className="w-full px-4 py-2 bg-white bg-opacity-20 border border-white border-opacity-30 rounded-lg text-white"
              >
                <option value="Indian" className="bg-gray-800">Indian</option>
                <option value="Foreign" className="bg-gray-800">Foreign</option>
              </select>
            </div>

            <button
              type="submit"
              className="w-full py-3 bg-gradient-to-r from-blue-500 to-cyan-600 text-white font-bold rounded-lg hover:from-blue-600 hover:to-cyan-700 transition"
            >
              Add Player
            </button>
          </form>

          {/* CSV Upload */}
          <div className="mt-6 pt-6 border-t border-white border-opacity-20">
            <h3 className="text-lg font-semibold text-white mb-4">Upload CSV</h3>
            <form onSubmit={handleCSVUpload} className="space-y-4">
              <div>
                <label className="block text-sm text-gray-300 mb-2">
                  Format: Name, BasePrice, Role, Nationality
                </label>
                <input
                  type="file"
                  accept=".csv"
                  onChange={(e) => setCsvFile(e.target.files[0])}
                  className="w-full px-4 py-2 bg-white bg-opacity-20 border border-white border-opacity-30 rounded-lg text-white"
                />
              </div>
              <button
                type="submit"
                disabled={!csvFile || !selectedRoom}
                className="w-full py-2 bg-green-600 hover:bg-green-700 text-white rounded-lg transition disabled:opacity-50"
              >
                <Upload className="w-4 h-4 inline mr-2" />
                Upload CSV
              </button>
            </form>
          </div>

          {message && (
            <div className="mt-4 p-3 bg-blue-500 bg-opacity-20 border border-blue-500 rounded-lg text-blue-300 text-sm">
              {message}
            </div>
          )}
        </div>

        {/* Players List */}
        <div className="bg-white bg-opacity-10 backdrop-blur-lg rounded-xl p-6 border border-white border-opacity-20">
          <h2 className="text-2xl font-bold text-white mb-4">Players Pool ({players.length})</h2>
          <div className="space-y-2 max-h-[600px] overflow-y-auto">
            {players.map((player) => (
              <div
                key={player.id}
                className="p-3 bg-white bg-opacity-5 rounded-lg flex items-center justify-between"
              >
                <div>
                  <p className="text-white font-semibold">{player.name}</p>
                  <p className="text-sm text-gray-400">
                    {player.role} • {player.nationality} • Base: {formatCurrency(player.base_price)}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

// Auction Controller
function AuctionController({ roomData, setView }) {
  const [rooms, setRooms] = useState([]);
  const [selectedRoom, setSelectedRoom] = useState(roomData?.id || '');
  const [roomCode, setRoomCode] = useState(roomData?.code || '');
  const [players, setPlayers] = useState([]);
  const [teams, setTeams] = useState([]);
  const [auctionActive, setAuctionActive] = useState(false);
  const [currentPlayer, setCurrentPlayer] = useState(null);
  const [timer, setTimer] = useState(0);
  const [currentBid, setCurrentBid] = useState(0);
  const [bidTeam, setBidTeam] = useState(null);
  const socketRef = useRef(null);

  useEffect(() => {
    loadRooms();
  }, []);

  useEffect(() => {
    if (selectedRoom) {
      loadPlayers();
      loadTeams();
      connectSocket();
    }
    return () => {
      if (socketRef.current) {
        socketRef.current.disconnect();
      }
    };
  }, [selectedRoom, roomCode]);

  const loadRooms = async () => {
    try {
      const data = await api.call('/rooms');
      setRooms(data);
    } catch (err) {
      console.error(err);
    }
  };

  const loadPlayers = async () => {
    try {
      const data = await api.call(`/players?room_id=${selectedRoom}`);
      setPlayers(data);
    } catch (err) {
      console.error(err);
    }
  };

  const loadTeams = async () => {
    try {
      const response = await fetch(`${API_BASE}/rooms`, {
        headers: { 'Authorization': `Bearer ${localStorage.getItem('token')}` }
      });
      // Get teams for selected room - simplified approach
      setTeams([
        { id: 1, team_name: 'CSK', budget: 12000 },
        { id: 2, team_name: 'MI', budget: 12000 }
      ]);
    } catch (err) {
      console.error(err);
    }
  };

  const connectSocket = () => {
    const token = localStorage.getItem('token');
    socketRef.current = createSocket(SOCKET_URL);

    // Wait a moment for connection before emitting
    setTimeout(() => {
      socketRef.current.emit('join', { token, code: roomCode });
    }, 500);

    socketRef.current.on('auction_started', (data) => {
      setAuctionActive(true);
      const player = players.find(p => p.id === data.player_id);
      setCurrentPlayer(player);
      setCurrentBid(data.base_price);
      setTimer(data.ends_in);
    });

    socketRef.current.on('timer', (data) => {
      setTimer(data.remaining);
      setCurrentBid(data.current_bid);
      const team = teams.find(t => t.id === data.current_team_id);
      setBidTeam(team);
    });

    socketRef.current.on('bid_placed', (data) => {
      setCurrentBid(data.current_bid);
      const team = teams.find(t => t.id === data.current_team_id);
      setBidTeam(team);
    });

    socketRef.current.on('auction_ended', (data) => {
      setAuctionActive(false);
      setCurrentPlayer(null);
      setTimer(0);
      loadPlayers();
      loadTeams();
    });
  };

  const startAuction = (playerId) => {
    const token = localStorage.getItem('token');
    socketRef.current.emit('start_auction', {
      token,
      room_id: parseInt(selectedRoom),
      player_id: playerId
    });
  };

  const endAuction = () => {
    const token = localStorage.getItem('token');
    socketRef.current.emit('end_auction', {
      token,
      room_id: parseInt(selectedRoom)
    });
  };

  return (
    <div>
      <button
        onClick={() => setView('adminHome')}
        className="text-yellow-400 hover:text-yellow-300 mb-6 flex items-center gap-2"
      >
        ← Back to Dashboard
      </button>

      <div className="grid lg:grid-cols-3 gap-6">
        {/* Room Selection & Controls */}
        <div className="lg:col-span-1 space-y-6">
          <div className="bg-white bg-opacity-10 backdrop-blur-lg rounded-xl p-6 border border-white border-opacity-20">
            <h2 className="text-xl font-bold text-white mb-4">Room Selection</h2>
            <select
              value={selectedRoom}
              onChange={(e) => {
                const room = rooms.find(r => r.id === parseInt(e.target.value));
                setSelectedRoom(e.target.value);
                setRoomCode(room?.code || '');
              }}
              className="w-full px-4 py-2 bg-white bg-opacity-20 border border-white border-opacity-30 rounded-lg text-white mb-4"
            >
              <option value="" className="bg-gray-800">Select Room</option>
              {rooms.map((room) => (
                <option key={room.id} value={room.id} className="bg-gray-800">
                  Room {room.code} (ID: {room.id})
                </option>
              ))}
            </select>

            {roomCode && (
              <div className="p-4 bg-green-500 bg-opacity-20 border border-green-500 rounded-lg">
                <p className="text-sm text-gray-300">Room Code</p>
                <p className="text-2xl font-bold text-green-400">{roomCode}</p>
              </div>
            )}
          </div>

          {/* Auction Status */}
          {auctionActive && currentPlayer && (
            <div className="bg-gradient-to-br from-orange-500 to-red-600 rounded-xl p-6 shadow-lg">
              <div className="flex items-center justify-between mb-4">
                <h3 className="text-white font-bold">LIVE AUCTION</h3>
                <div className="w-3 h-3 bg-white rounded-full animate-pulse"></div>
              </div>
              
              <div className="bg-white bg-opacity-20 rounded-lg p-4 mb-4">
                <p className="text-white font-bold text-xl mb-2">{currentPlayer.name}</p>
                <p className="text-sm text-gray-200">
                  {currentPlayer.role} • {currentPlayer.nationality}
                </p>
              </div>

              <div className="flex items-center gap-3 mb-4">
                <Clock className="w-6 h-6 text-white" />
                <span className="text-3xl font-bold text-white">{timer.toFixed(1)}s</span>
              </div>

              <div className="bg-white bg-opacity-20 rounded-lg p-4 mb-4">
                <p className="text-sm text-gray-200 mb-1">Current Bid</p>
                <p className="text-2xl font-bold text-white">{formatCurrency(currentBid)}</p>
                {bidTeam && (
                  <p className="text-sm text-yellow-300 mt-1">{bidTeam.team_name}</p>
                )}
              </div>

              <button
                onClick={endAuction}
                className="w-full py-3 bg-white text-red-600 font-bold rounded-lg hover:bg-gray-100 transition"
              >
                End Auction
              </button>
            </div>
          )}

          {/* Teams Budget Overview */}
          <div className="bg-white bg-opacity-10 backdrop-blur-lg rounded-xl p-6 border border-white border-opacity-20">
            <h3 className="text-lg font-bold text-white mb-4">Teams Budget</h3>
            <div className="space-y-2 max-h-[300px] overflow-y-auto">
              {teams.map((team) => (
                <div key={team.id} className="p-2 bg-white bg-opacity-5 rounded">
                  <p className="text-white text-sm font-semibold">{team.team_name}</p>
                  <p className="text-yellow-400 text-xs">{formatCurrency(team.budget)}</p>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Available Players */}
        <div className="lg:col-span-2">
          <div className="bg-white bg-opacity-10 backdrop-blur-lg rounded-xl p-6 border border-white border-opacity-20">
            <h2 className="text-2xl font-bold text-white mb-4">Available Players ({players.length})</h2>
            
            <div className="grid md:grid-cols-2 gap-4 max-h-[700px] overflow-y-auto">
              {players.map((player) => (
                <div
                  key={player.id}
                  className="p-4 bg-white bg-opacity-5 rounded-lg border border-white border-opacity-10 hover:bg-opacity-10 transition"
                >
                  <div className="flex items-start justify-between mb-3">
                    <div>
                      <h3 className="text-white font-bold text-lg">{player.name}</h3>
                      <p className="text-gray-400 text-sm">
                        {player.role} • {player.nationality}
                      </p>
                    </div>
                    <span className="px-2 py-1 bg-yellow-500 bg-opacity-20 text-yellow-400 text-xs rounded">
                      {formatCurrency(player.base_price)}
                    </span>
                  </div>
                  
                  <button
                    onClick={() => startAuction(player.id)}
                    disabled={auctionActive}
                    className="w-full py-2 bg-gradient-to-r from-blue-500 to-cyan-600 text-white font-semibold rounded-lg hover:from-blue-600 hover:to-cyan-700 transition disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    Start Auction
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

// Owner Dashboard
function OwnerDashboard({ view, setView }) {
  const [roomData, setRoomData] = useState(null);
  const [teamData, setTeamData] = useState(null);

  return (
    <div className="max-w-7xl mx-auto px-4 py-8">
      {view === 'ownerHome' && <OwnerHome setView={setView} setRoomData={setRoomData} setTeamData={setTeamData} />}
      {view === 'joinRoom' && <JoinRoomPage setView={setView} setRoomData={setRoomData} />}
      {view === 'selectTeam' && <SelectTeamPage roomData={roomData} setView={setView} setTeamData={setTeamData} />}
      {view === 'liveBidding' && <LiveBiddingPage roomData={roomData} teamData={teamData} setView={setView} />}
      {view === 'squadDashboard' && <SquadDashboard teamData={teamData} setView={setView} />}
    </div>
  );
}

// Owner Home
function OwnerHome({ setView, setRoomData, setTeamData }) {
  const menuItems = [
    { icon: Users, label: 'Join Room', action: 'joinRoom', color: 'from-blue-500 to-cyan-600' },
    { icon: Trophy, label: 'Select Team', action: 'selectTeam', color: 'from-purple-500 to-pink-600' },
    { icon: TrendingUp, label: 'Live Bidding', action: 'liveBidding', color: 'from-orange-500 to-red-600' },
    { icon: Users, label: 'My Squad', action: 'squadDashboard', color: 'from-green-500 to-emerald-600' }
  ];

  return (
    <div className="space-y-8">
      <h2 className="text-3xl font-bold text-white">Team Owner Dashboard</h2>
      
      <div className="grid md:grid-cols-2 lg:grid-cols-4 gap-6">
        {menuItems.map((item) => (
          <button
            key={item.action}
            onClick={() => setView(item.action)}
            className={`bg-gradient-to-br ${item.color} p-6 rounded-xl shadow-lg hover:scale-105 transition transform`}
          >
            <item.icon className="w-12 h-12 text-white mb-4" />
            <h3 className="text-lg font-bold text-white">{item.label}</h3>
          </button>
        ))}
      </div>

      <div className="bg-white bg-opacity-10 backdrop-blur-lg rounded-xl p-6 border border-white border-opacity-20">
        <h3 className="text-xl font-bold text-white mb-4">Quick Guide</h3>
        <div className="space-y-3 text-gray-300">
          <p>1. <span className="text-yellow-400">Join a Room</span> using the room code provided by the admin</p>
          <p>2. <span className="text-yellow-400">Select Your Team</span> from the available IPL franchises</p>
          <p>3. <span className="text-yellow-400">Participate in Live Bidding</span> to build your squad</p>
          <p>4. <span className="text-yellow-400">View Your Squad</span> and manage your budget</p>
        </div>
      </div>
    </div>
  );
}

// Join Room Page
function JoinRoomPage({ setView, setRoomData }) {
  const [code, setCode] = useState('');
  const [role, setRole] = useState('owner');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState(false);

  const handleJoin = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError('');

    try {
      const data = await api.call('/rooms/join', {
        method: 'POST',
        body: JSON.stringify({ code, as: role })
      });
      setSuccess(true);
      setRoomData({ id: data.room_id, code });
      setTimeout(() => setView('selectTeam'), 1500);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="max-w-2xl mx-auto">
      <button
        onClick={() => setView('ownerHome')}
        className="text-yellow-400 hover:text-yellow-300 mb-6 flex items-center gap-2"
      >
        ← Back to Dashboard
      </button>

      <div className="bg-white bg-opacity-10 backdrop-blur-lg rounded-xl p-8 border border-white border-opacity-20">
        <h2 className="text-2xl font-bold text-white mb-6">Join Auction Room</h2>

        {!success ? (
          <form onSubmit={handleJoin} className="space-y-6">
            <div>
              <label className="block text-sm font-medium text-gray-200 mb-2">Room Code</label>
              <input
                type="text"
                value={code}
                onChange={(e) => setCode(e.target.value.toUpperCase())}
                placeholder="Enter 6-digit code"
                className="w-full px-4 py-3 bg-white bg-opacity-20 border border-white border-opacity-30 rounded-lg text-white text-center text-2xl font-bold tracking-widest"
                maxLength={6}
                required
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-200 mb-2">Join As</label>
              <select
                value={role}
                onChange={(e) => setRole(e.target.value)}
                className="w-full px-4 py-3 bg-white bg-opacity-20 border border-white border-opacity-30 rounded-lg text-white"
              >
                <option value="owner" className="bg-gray-800">Team Owner</option>
                <option value="auctioneer" className="bg-gray-800">Auctioneer</option>
              </select>
            </div>

            {error && (
              <div className="flex items-center gap-2 p-3 bg-red-500 bg-opacity-20 border border-red-500 rounded-lg">
                <AlertCircle className="w-5 h-5 text-red-300" />
                <p className="text-sm text-red-300">{error}</p>
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full py-3 bg-gradient-to-r from-blue-500 to-cyan-600 text-white font-bold rounded-lg hover:from-blue-600 hover:to-cyan-700 transition disabled:opacity-50"
            >
              {loading ? 'Joining...' : 'Join Room'}
            </button>
          </form>
        ) : (
          <div className="text-center py-8">
            <div className="w-16 h-16 bg-green-500 rounded-full flex items-center justify-center mx-auto mb-4">
              <svg className="w-8 h-8 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
              </svg>
            </div>
            <p className="text-xl text-white font-semibold">Successfully Joined!</p>
            <p className="text-gray-300 mt-2">Redirecting to team selection...</p>
          </div>
        )}
      </div>
    </div>
  );
}

// Select Team Page
function SelectTeamPage({ roomData, setView, setTeamData }) {
  const [teams, setTeams] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (roomData) {
      loadTeams();
    }
  }, [roomData]);

  const loadTeams = async () => {
    // Mock data - in production, fetch from API
    setTeams([
      { id: 1, team_name: 'Chennai Super Kings', budget: 12000, owner_user_id: null },
      { id: 2, team_name: 'Mumbai Indians', budget: 12000, owner_user_id: null },
      { id: 3, team_name: 'Royal Challengers Bengaluru', budget: 12000, owner_user_id: null },
      { id: 4, team_name: 'Kolkata Knight Riders', budget: 12000, owner_user_id: null },
      { id: 5, team_name: 'Rajasthan Royals', budget: 12000, owner_user_id: null },
      { id: 6, team_name: 'Punjab Kings', budget: 12000, owner_user_id: null },
      { id: 7, team_name: 'Sunrisers Hyderabad', budget: 12000, owner_user_id: null },
      { id: 8, team_name: 'Delhi Capitals', budget: 12000, owner_user_id: null },
      { id: 9, team_name: 'Gujarat Titans', budget: 12000, owner_user_id: null },
      { id: 10, team_name: 'Lucknow Super Giants', budget: 12000, owner_user_id: null }
    ]);
  };

  const handleSelectTeam = async (team) => {
    setLoading(true);
    setError('');

    try {
      await api.call('/rooms/select_team', {
        method: 'POST',
        body: JSON.stringify({
          room_id: roomData.id,
          team_name: team.team_name
        })
      });
      setTeamData({ ...team, room_id: roomData.id });
      setView('liveBidding');
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div>
      <button
        onClick={() => setView('ownerHome')}
        className="text-yellow-400 hover:text-yellow-300 mb-6 flex items-center gap-2"
      >
        ← Back to Dashboard
      </button>

      <div className="bg-white bg-opacity-10 backdrop-blur-lg rounded-xl p-8 border border-white border-opacity-20">
        <h2 className="text-2xl font-bold text-white mb-2">Select Your Team</h2>
        <p className="text-gray-300 mb-6">Choose an IPL franchise to manage</p>

        {error && (
          <div className="mb-4 p-3 bg-red-500 bg-opacity-20 border border-red-500 rounded-lg text-red-300">
            {error}
          </div>
        )}

        <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-4">
          {teams.map((team) => (
            <button
              key={team.id}
              onClick={() => handleSelectTeam(team)}
              disabled={loading || team.owner_user_id}
              className={`p-6 rounded-xl border-2 transition ${
                team.owner_user_id
                  ? 'bg-gray-700 bg-opacity-30 border-gray-600 cursor-not-allowed opacity-50'
                  : 'bg-white bg-opacity-5 border-white border-opacity-20 hover:bg-opacity-10 hover:border-yellow-400'
              }`}
            >
              <Trophy className="w-8 h-8 text-yellow-400 mb-3" />
              <h3 className="text-white font-bold mb-2">{team.team_name}</h3>
              <p className="text-sm text-gray-300">Budget: {formatCurrency(team.budget)}</p>
              {team.owner_user_id && (
                <p className="text-xs text-red-400 mt-2">Already Taken</p>
              )}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

// Live Bidding Page
function LiveBiddingPage({ roomData, teamData, setView }) {
  const [auctionActive, setAuctionActive] = useState(false);
  const [currentPlayer, setCurrentPlayer] = useState(null);
  const [timer, setTimer] = useState(0);
  const [currentBid, setCurrentBid] = useState(0);
  const [bidTeam, setBidTeam] = useState(null);
  const [myBudget, setMyBudget] = useState(teamData?.budget || 12000);
  const [recentBids, setRecentBids] = useState([]);
  const socketRef = useRef(null);

  useEffect(() => {
    if (roomData) {
      connectSocket();
    }
    return () => {
      if (socketRef.current) {
        socketRef.current.disconnect();
      }
    };
  }, [roomData]);

  const connectSocket = () => {
    const token = localStorage.getItem('token');
    socketRef.current = createSocket(SOCKET_URL);

    // Wait a moment for connection before emitting
    setTimeout(() => {
      socketRef.current.emit('join', { token, code: roomData.code });
    }, 500);

    socketRef.current.on('auction_started', (data) => {
      setAuctionActive(true);
      setCurrentPlayer({ id: data.player_id, base_price: data.base_price });
      setCurrentBid(data.base_price);
      setTimer(data.ends_in);
      setRecentBids([]);
    });

    socketRef.current.on('timer', (data) => {
      setTimer(data.remaining);
      setCurrentBid(data.current_bid);
      setBidTeam(data.current_team_id);
    });

    socketRef.current.on('bid_placed', (data) => {
      setCurrentBid(data.current_bid);
      setBidTeam(data.current_team_id);
      setRecentBids(prev => [{
        amount: data.current_bid,
        team_id: data.current_team_id,
        time: new Date().toLocaleTimeString()
      }, ...prev].slice(0, 10));
    });

    socketRef.current.on('auction_ended', (data) => {
      setAuctionActive(false);
      setCurrentPlayer(null);
      setTimer(0);
      if (data.winner_team_id === teamData?.id) {
        setMyBudget(prev => prev - data.final_price);
      }
    });
  };

  const placeBid = (increment) => {
    const token = localStorage.getItem('token');
    socketRef.current.emit('place_bid', {
      token,
      room_id: roomData.id,
      team_id: teamData.id,
      increment
    });
  };

  return (
    <div>
      <button
        onClick={() => setView('ownerHome')}
        className="text-yellow-400 hover:text-yellow-300 mb-6 flex items-center gap-2"
      >
        ← Back to Dashboard
      </button>

      <div className="grid lg:grid-cols-3 gap-6">
        {/* Team Info */}
        <div className="lg:col-span-1 space-y-6">
          <div className="bg-gradient-to-br from-yellow-500 to-orange-600 rounded-xl p-6 shadow-lg">
            <Trophy className="w-12 h-12 text-white mb-3" />
            <h3 className="text-white font-bold text-xl mb-2">{teamData?.team_name}</h3>
            <div className="bg-white bg-opacity-20 rounded-lg p-3">
              <p className="text-sm text-gray-100">Available Budget</p>
              <p className="text-2xl font-bold text-white">{formatCurrency(myBudget)}</p>
            </div>
          </div>

          {/* Recent Bids */}
          <div className="bg-white bg-opacity-10 backdrop-blur-lg rounded-xl p-6 border border-white border-opacity-20">
            <h3 className="text-lg font-bold text-white mb-4">Recent Bids</h3>
            <div className="space-y-2 max-h-[300px] overflow-y-auto">
              {recentBids.map((bid, idx) => (
                <div key={idx} className="p-2 bg-white bg-opacity-5 rounded text-sm">
                  <p className="text-white font-semibold">{formatCurrency(bid.amount)}</p>
                  <p className="text-gray-400 text-xs">{bid.time}</p>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Auction Area */}
        <div className="lg:col-span-2">
          {auctionActive && currentPlayer ? (
            <div className="bg-gradient-to-br from-purple-600 to-pink-600 rounded-xl p-8 shadow-2xl">
              <div className="text-center mb-6">
                <div className="inline-flex items-center gap-2 px-4 py-2 bg-white bg-opacity-20 rounded-full mb-4">
                  <div className="w-2 h-2 bg-white rounded-full animate-pulse"></div>
                  <span className="text-white font-semibold">LIVE AUCTION</span>
                </div>
                <h2 className="text-4xl font-bold text-white mb-2">
                  {currentPlayer.name || 'Player Name'}
                </h2>
                <p className="text-gray-200">Base Price: {formatCurrency(currentPlayer.base_price)}</p>
              </div>

              <div className="bg-white bg-opacity-20 rounded-xl p-6 mb-6">
                <div className="flex items-center justify-center gap-4 mb-4">
                  <Clock className="w-8 h-8 text-white" />
                  <span className="text-5xl font-bold text-white">{timer.toFixed(1)}</span>
                </div>

                <div className="text-center">
                  <p className="text-gray-200 mb-2">Current Bid</p>
                  <p className="text-4xl font-bold text-white">{formatCurrency(currentBid)}</p>
                  {bidTeam && (
                    <p className="text-yellow-300 mt-2">
                      {bidTeam === teamData?.id ? 'Your Bid' : 'Opponent Bid'}
                    </p>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <button
                  onClick={() => placeBid(0.5)}
                  disabled={currentBid + 0.5 > myBudget}
                  className="py-4 bg-white text-purple-600 font-bold rounded-xl hover:bg-gray-100 transition disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  Bid +₹0.5L
                </button>
                <button
                  onClick={() => placeBid(1.0)}
                  disabled={currentBid + 1.0 > myBudget}
                  className="py-4 bg-yellow-400 text-purple-900 font-bold rounded-xl hover:bg-yellow-300 transition disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  Bid +₹1.0L
                </button>
              </div>
            </div>
          ) : (
            <div className="bg-white bg-opacity-10 backdrop-blur-lg rounded-xl p-12 border border-white border-opacity-20 text-center">
              <Clock className="w-16 h-16 text-gray-400 mx-auto mb-4" />
              <h3 className="text-2xl font-bold text-white mb-2">Waiting for Auction</h3>
              <p className="text-gray-400">The auctioneer will start the next player auction shortly</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

// Squad Dashboard
function SquadDashboard({ teamData, setView }) {
  const [squad, setSquad] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (teamData) {
      loadSquad();
    }
  }, [teamData]);

  const loadSquad = async () => {
    try {
      const data = await api.call(`/squad/${teamData.id}`);
      setSquad(data);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  const totalSpent = squad.reduce((sum, player) => sum + parseFloat(player.price), 0);
  const remainingBudget = 12000 - totalSpent;

  return (
    <div>
      <button
        onClick={() => setView('ownerHome')}
        className="text-yellow-400 hover:text-yellow-300 mb-6 flex items-center gap-2"
      >
        ← Back to Dashboard
      </button>

      <div className="grid lg:grid-cols-4 gap-6 mb-6">
        <div className="bg-gradient-to-br from-blue-500 to-cyan-600 rounded-xl p-6 shadow-lg">
          <Users className="w-8 h-8 text-white mb-2" />
          <p className="text-gray-100 text-sm">Squad Size</p>
          <p className="text-3xl font-bold text-white">{squad.length}</p>
        </div>

        <div className="bg-gradient-to-br from-green-500 to-emerald-600 rounded-xl p-6 shadow-lg">
          <Trophy className="w-8 h-8 text-white mb-2" />
          <p className="text-gray-100 text-sm">Remaining Budget</p>
          <p className="text-2xl font-bold text-white">{formatCurrency(remainingBudget)}</p>
        </div>

        <div className="bg-gradient-to-br from-orange-500 to-red-600 rounded-xl p-6 shadow-lg">
          <TrendingUp className="w-8 h-8 text-white mb-2" />
          <p className="text-gray-100 text-sm">Total Spent</p>
          <p className="text-2xl font-bold text-white">{formatCurrency(totalSpent)}</p>
        </div>

        <div className="bg-gradient-to-br from-purple-500 to-pink-600 rounded-xl p-6 shadow-lg">
          <Trophy className="w-8 h-8 text-white mb-2" />
          <p className="text-gray-100 text-sm">Team</p>
          <p className="text-lg font-bold text-white">{teamData?.team_name || 'Your Team'}</p>
        </div>
      </div>

      <div className="bg-white bg-opacity-10 backdrop-blur-lg rounded-xl p-6 border border-white border-opacity-20">
        <h2 className="text-2xl font-bold text-white mb-6">Your Squad</h2>

        {loading ? (
          <p className="text-gray-400 text-center py-8">Loading squad...</p>
        ) : squad.length === 0 ? (
          <p className="text-gray-400 text-center py-8">No players in your squad yet</p>
        ) : (
          <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-4">
            {squad.map((player) => (
              <div
                key={player.id}
                className="p-4 bg-white bg-opacity-5 rounded-lg border border-white border-opacity-10"
              >
                <h3 className="text-white font-bold text-lg mb-2">{player.name}</h3>
                <div className="flex items-center justify-between text-sm">
                  <span className="text-gray-400">{player.role}</span>
                  <span className="px-2 py-1 bg-yellow-500 bg-opacity-20 text-yellow-400 rounded">
                    {formatCurrency(player.price)}
                  </span>
                </div>
                <p className="text-xs text-gray-500 mt-1">{player.nationality}</p>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}