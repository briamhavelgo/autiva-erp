import { makeConfig } from "@autiva/config/eslint";

export default [...makeConfig(), { ignores: [".next-qa/**"] }];
