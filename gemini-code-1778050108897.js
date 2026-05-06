const express = require('express');
const http = require('http');
const { Server } = require('socket.io');

const app = express();
const server = http.createServer(app);
const io = new Server(server);

const players = {};
const colors = ['red', 'blue', 'yellow', 'green'];
let turnIndex = 0;

// --- SERVER LOGIC ---
app.get('/', (req, res) => {
    res.send(htmlContent);
});

io.on('connection', (socket) => {
    // Assign a color to the new player
    const assignedColor = colors.find(c => !Object.values(players).includes(c));
    if (assignedColor) {
        players[socket.id] = assignedColor;
        socket.emit('init', { color: assignedColor, turn: turnIndex });
    }

    // Sync moves across all players
    socket.on('moveMade', (data) => {
        turnIndex = data.nextTurn;
        socket.broadcast.emit('syncGame', data);
    });

    socket.on('disconnect', () => {
        delete players[socket.id];
    });
});

// Use dynamic port for hosting services like Render[cite: 1]
const PORT = process.env.PORT || 3000; 
server.listen(PORT, () => {
    console.log(`Server running on port ${PORT}`);
});

// --- CLIENT HTML/GAME LOGIC ---
const htmlContent = `
<!DOCTYPE html>
<html>
<head>
    <title>4-Player Multiplayer Game</title>
    <script src="/socket.io/socket.io.js"></script>
    <style>
        :root { --bg: #1a1a1a; --sq-light: #f0d9b5; --sq-dark: #b58863; 
                --red: #ff4d4d; --blue: #4d94ff; --yellow: #ffdb4d; --green: #4dff88; }
        body { background: var(--bg); color: white; font-family: sans-serif; display: flex; flex-direction: column; align-items: center; }
        .board { display: grid; grid-template-columns: repeat(14, 45px); grid-template-rows: repeat(14, 45px); border: 10px solid #333; margin-top: 20px;}
        .sq { width: 45px; height: 45px; display: flex; justify-content: center; align-items: center; font-size: 32px; cursor: pointer; position: relative; }
        .light { background-color: var(--sq-light); }
        .dark { background-color: var(--sq-dark); }
        .void { visibility: hidden; pointer-events: none; }
        .selected { background-color: #f39c12 !important; }
        .hint::after { content: ''; width: 15px; height: 15px; background: rgba(0,0,0,0.3); border-radius: 50%; position: absolute; }
        .p-red { color: var(--red); } .p-blue { color: var(--blue); } .p-yellow { color: var(--yellow); } .p-green { color: var(--green); }
        #status { font-size: 1.2rem; margin-top: 20px; padding: 10px; background: #333; border-radius: 8px; }
    </style>
</head>
<body>
    <div id="status">Waiting for server...</div>
    <div id="board" class="board"></div>

    <script>
        const socket = io();
        const boardEl = document.getElementById('board');
        const statusEl = document.getElementById('status');
        const playerOrder = ['red', 'blue', 'yellow', 'green'];
        
        let myColor = null;
        let turnIndex = 0;
        let selectedSq = null;
        let validMoves = [];
        const PIECES = { K: '♚', Q: '♛', R: '♜', B: '♝', N: '♞', P: '♟' };

        // Initial Game State[cite: 1]
        let gameState = [
            [13, 6, 'red', 'K'], [13, 7, 'red', 'Q'], [12, 6, 'red', 'P'], [12, 7, 'red', 'P'],
            [6, 0, 'blue', 'Q'], [7, 0, 'blue', 'K'], [6, 1, 'blue', 'P'], [7, 1, 'blue', 'P'],
            [0, 6, 'yellow', 'K'], [0, 7, 'yellow', 'Q'], [1, 6, 'yellow', 'P'], [1, 7, 'yellow', 'P'],
            [6, 13, 'green', 'Q'], [7, 13, 'green', 'K'], [6, 12, 'green', 'P'], [7, 12, 'green', 'P']
        ];

        socket.on('init', (data) => {
            myColor = data.color;
            turnIndex = data.turn;
            updateUI();
        });

        socket.on('syncGame', (data) => {
            gameState = data.state;
            turnIndex = data.nextTurn;
            updateUI();
        });

        function initBoard() {
            boardEl.innerHTML = '';
            for (let r = 0; r < 14; r++) {
                for (let c = 0; c < 14; c++) {
                    const sq = document.createElement('div');
                    // Create the 14x14 cross board shape[cite: 1]
                    sq.className = "sq " + ((r<3||r>10)&&(c<3||c>10) ? 'void' : (r+c)%2===0 ? 'light' : 'dark');
                    sq.dataset.r = r; sq.dataset.c = c;
                    sq.onclick = () => handleClick(r, c);
                    boardEl.appendChild(sq);
                }
            }
            render();
        }

        function render() {
            document.querySelectorAll('.sq').forEach(s => { 
                s.innerText = ''; 
                s.className = s.className.split(' ').filter(c => !c.startsWith('p-') && c!=='selected' && c!=='hint').join(' ');
            });
            gameState.forEach(([r, c, color, type]) => {
                const sq = document.querySelector(\`[data-r="\${r}"][data-c="\${c}"]\`);
                if(sq) { sq.innerText = PIECES[type]; sq.classList.add('p-' + color); }
            });
        }

        function handleClick(r, c) {
            // "Movement Laws": Only move if it is your turn[cite: 1]
            if (playerOrder[turnIndex] !== myColor) return;
            const piece = gameState.find(p => p[0] === r && p[1] === c);

            if (selectedSq && validMoves.some(m => m[0] === r && m[1] === c)) {
                gameState = gameState.filter(p => !(p[0] === r && p[1] === c)); // Capture
                selectedSq[0] = r; selectedSq[1] = c; // Move
                turnIndex = (turnIndex + 1) % 4; // Change Turn
                
                socket.emit('moveMade', { state: gameState, nextTurn: turnIndex });
                selectedSq = null; validMoves = [];
                updateUI();
                return;
            }

            if (piece && piece[2] === myColor) {
                selectedSq = piece;
                validMoves = getValidMoves(r, c);
                updateHighlights();
            }
        }

        // Simple movement laws for 4 players
        function getValidMoves(r, c) {
            return [
                [r-1, c], [r+1, c], [r, c-1], [r, c+1], // Up, Down, Left, Right
                [r-1, c-1], [r-1, c+1], [r+1, c-1], [r+1, c+1] // Diagonals
            ].filter(m => m[0]>=0 && m[0]<14 && m[1]>=0 && m[1]<14);
        }

        function updateUI() {
            const current = playerOrder[turnIndex];
            statusEl.innerHTML = \`You: <b style="color:var(--\${myColor})">\${myColor}</b> | Turn: <b style="color:var(--\${current})">\${current}</b>\`;
            render();
        }

        function updateHighlights() {
            document.querySelectorAll('.sq').forEach(s => s.classList.remove('selected', 'hint'));
            if(selectedSq) {
                document.querySelector(\`[data-r="\${selectedSq[0]}"][data-c="\${selectedSq[1]}"]\`).classList.add('selected');
                validMoves.forEach(m => {
                    const sq = document.querySelector(\`[data-r="\${m[0]}"][data-c="\${m[1]}"]\`);
                    if(sq) sq.classList.add('hint');
                });
            }
        }

        initBoard();
    </script>
</body>
</html>
\`;