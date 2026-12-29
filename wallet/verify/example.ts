// The two CSVs use LF line endings and differ by exactly one byte.
export const original = 'item,size,quantity\nposter,A3,120\n'
export const changed = original.replace('120', '170')

// A disposable, local v1 chain. Never use these as defaults for a user's files.
export const sampleTx = '58f9bb6a9f7abf6ed579dc1198a874600da189dd9685b5291bd83994c82c6569'
export const sampleChain = '278eddb535f9f2065a4f010b572e7cef8e3e894bd015dd7add62238408b5a957'
