/** The role of the market page, in the URL. Shared by the server and the browser. */
import { createLoader, parseAsStringLiteral } from "nuqs/server";
import { ROLE_OPTIONS } from "../profile/rules";

export const marketParams = { role: parseAsStringLiteral(ROLE_OPTIONS) };
export const loadMarketParams = createLoader(marketParams);
