import {MAX_WIZ_BULBS, type RemoteInfo, type UdpSocket} from '@ambientlight/core';
import udp, {type Buffer} from 'react-native-udp';

export async function openSocket(): Promise<UdpSocket> {
  const socket = udp.createSocket({type: 'udp4'});
  // Each bulb has a reply listener during parallel snapshots and restore readback.
  socket.setMaxListeners(MAX_WIZ_BULBS);
  const close = () => new Promise<void>((resolve, reject) => {
    socket.once('error', reject);
    socket.close(() => { socket.removeListener('error', reject); resolve(); });
  });
  try {
    await new Promise<void>((resolve, reject) => {
      socket.once('error', reject);
      socket.bind(0, '0.0.0.0', (error?: Error) => {
        if (error) return;
        socket.removeListener('error', reject);
        resolve();
      });
    });
  } catch (error) {
    try {
      await close();
    } catch {
      // Keep the bind error, which explains why the connection could not open.
    }
    throw error;
  }
  return {
    send: (message, port, address) => new Promise<void>((resolve, reject) => {
      socket.send(message, undefined, undefined, port, address, error => error ? reject(error) : resolve());
    }),
    onMessage(listener) {
      const receive = (data: Buffer, remote: RemoteInfo) => listener(data.toString('utf8'), remote);
      socket.on('message', receive);
      return () => { socket.removeListener('message', receive); };
    },
    close,
  };
}
