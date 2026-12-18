import { io } from 'socket.io-client';

const API_URL = import.meta.env.VITE_API_URL ?? 'http://localhost:3000/api/v1';

export function createRealtimeSocket() {
  return io(new URL(API_URL, window.location.origin).origin, {
    autoConnect: false,
    withCredentials: true
  });
}
