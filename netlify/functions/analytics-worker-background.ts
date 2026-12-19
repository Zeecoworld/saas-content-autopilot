import { backgroundJob } from "../../src/lib/background";
import { syncAnalytics } from "../../src/lib/analytics";
import { getStorage } from "../../src/lib/storage";

export default backgroundJob(() => syncAnalytics(getStorage()));
