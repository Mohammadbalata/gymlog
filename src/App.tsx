import { useHashRoute } from './hooks/useHashRoute';
import { BottomNav } from './components/layout/BottomNav';
import { RestTimerBar } from './components/workout/RestTimerBar';
import { HomePage } from './pages/HomePage';
import { WorkoutPage } from './pages/WorkoutPage';
import { HistoryPage } from './pages/HistoryPage';
import { SettingsPage } from './pages/SettingsPage';
import { ExercisesPage } from './pages/ExercisesPage';
import { TemplatesPage } from './pages/TemplatesPage';
import { TemplateEditPage } from './pages/TemplateEditPage';

export function App() {
  const route = useHashRoute();
  return (
    <>
      {route.name === 'home' && <HomePage />}
      {route.name === 'workout' && <WorkoutPage key={route.id} id={route.id} />}
      {route.name === 'history' && <HistoryPage />}
      {route.name === 'exercises' && <ExercisesPage />}
      {route.name === 'templates' && <TemplatesPage />}
      {route.name === 'template' && <TemplateEditPage key={route.id} id={route.id} />}
      {route.name === 'settings' && <SettingsPage />}
      <RestTimerBar />
      <BottomNav route={route} />
    </>
  );
}
