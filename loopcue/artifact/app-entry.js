// The web app (Hub, Studio, phone controller, pay page) inside a device frame.
import { boot } from './bridge.js';

boot.then(() => import('../client/src/main.jsx'));
