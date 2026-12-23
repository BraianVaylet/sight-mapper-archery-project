import { createFileRoute } from '@tanstack/react-router';
import { FeedbackScreen } from '../features/feedback/feedback-screen.js';

/** A comment for the author, from the menu (RF-ACC-08). */
export const Route = createFileRoute('/_app/feedback')({
  component: function FeedbackRoute() {
    return <FeedbackScreen />;
  },
});
