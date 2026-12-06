import { useHashRoute } from './hooks/useHashRoute';
import { BottomNav } from './components/layout/BottomNav';
import { HomePage } from './pages/HomePage';
import { WorkoutPage } from './pages/WorkoutPage';
import { HistoryPage } from './pages/HistoryPage';
import { SettingsPage } from './pages/SettingsPage';

export function App() {
  const route = useHashRoute();
  return (
    <>
      {route.name === 'home' && <HomePage />}
      {route.name === 'workout' && <WorkoutPage key={route.id} id={route.id} />}
      {route.name === 'history' && <HistoryPage />}
      {route.name === 'settings' && <SettingsPage />}
      <BottomNav route={route} />
    </>
  );
}
