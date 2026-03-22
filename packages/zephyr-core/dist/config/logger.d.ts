import winston from "winston";
/**
 * Create logger
 */
declare const logger: winston.Logger;
export declare function createChildLogger(module: string): winston.Logger;
export default logger;
