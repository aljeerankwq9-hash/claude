import { route } from '../../shared/router.js';

export const onRequest = ({ request, env }) => route(request, env.ROOMS);
