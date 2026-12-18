import { requireOptionalNativeModule } from 'expo'

const native = requireOptionalNativeModule<{ get(): string[] }>('LocalAddresses')

/** Empty where the module does not exist (iOS). */
export const localAddresses = (): string[] => native?.get() ?? []
