import { Redirect } from 'expo-router';

/** Any unknown link (an old deep link, or a preview opened at another path) goes to Today. */
export default function NotFound() {
  return <Redirect href="/" />;
}
