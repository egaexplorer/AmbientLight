import {AppRegistry} from 'react-native';
import App from './App';
import {runSync} from './syncTask';
import {capture} from './screenCapture';
import {openSocket} from './udp';

AppRegistry.registerComponent('AmbientLight', () => App);
AppRegistry.registerHeadlessTask('AmbientLightSync', () => data => runSync(data, capture, openSocket));
