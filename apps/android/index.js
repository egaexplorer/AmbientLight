import {AppRegistry} from 'react-native';
import App from './App';
import {runSync} from './syncTask';

AppRegistry.registerComponent('AmbientLight', () => App);
AppRegistry.registerHeadlessTask('AmbientLightSync', () => runSync);
