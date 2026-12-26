import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { PlayroomProvider } from './context/PlayroomContext';
import { CataloguePage } from './pages/CataloguePage';
import { GameDetailsPage } from './pages/GameDetailsPage';
import { LeaguePage } from './pages/LeaguePage';
import { DuelPage } from './pages/DuelPage';
import { ProfilePage } from './pages/ProfilePage';
import { SettingsPage } from './pages/SettingsPage';
import { AuthPage } from './pages/AuthPage';
import { BlockudokuPage } from './pages/games/BlockudokuPage';
import { SolitairePage } from './pages/games/SolitairePage';
import { Game2048Page } from './pages/games/Game2048Page';
import { SudokuPage } from './pages/games/SudokuPage';
import { MemoryPage } from './pages/games/MemoryPage';
import { ChessPage } from './pages/games/ChessPage';

export function App() {
  return (
    <PlayroomProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/" element={<CataloguePage />} />
          <Route path="/games/:gameId" element={<GameDetailsPage />} />
          <Route path="/play/blockudoku" element={<BlockudokuPage />} />
          <Route path="/play/solitaire" element={<SolitairePage />} />
          <Route path="/play/2048" element={<Game2048Page />} />
          <Route path="/play/sudoku" element={<SudokuPage />} />
          <Route path="/play/memory" element={<MemoryPage />} />
          <Route path="/play/chess" element={<ChessPage />} />
          <Route path="/chess/:code" element={<ChessPage />} />
          <Route path="/league" element={<LeaguePage />} />
          <Route path="/duel/:code" element={<DuelPage />} />
          <Route path="/profile" element={<ProfilePage />} />
          <Route path="/settings" element={<SettingsPage />} />
          <Route path="/auth" element={<AuthPage />} />
          <Route path="/auth/callback" element={<AuthPage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </PlayroomProvider>
  );
}

export default App;
