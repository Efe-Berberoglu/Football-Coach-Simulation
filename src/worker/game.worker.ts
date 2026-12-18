import { expose } from 'comlink';
import { createSaveStore } from '../save/store';
import { createGame } from './game';

expose(createGame(createSaveStore()));
