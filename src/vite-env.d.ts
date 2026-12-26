/// <reference types="vite/client" />

interface GgwaveEnumValue {
  value?: number;
}

interface GgwaveParameters {
  payloadLength: number;
  sampleRateInp: number;
  sampleRateOut: number;
  sampleRate: number;
  samplesPerFrame: number;
  soundMarkerThreshold: number;
  sampleFormatInp: GgwaveEnumValue;
  sampleFormatOut: GgwaveEnumValue;
  operatingMode: number;
}

interface GgwaveModule {
  SampleFormat: {
    GGWAVE_SAMPLE_FORMAT_UNDEFINED: GgwaveEnumValue;
    GGWAVE_SAMPLE_FORMAT_U8: GgwaveEnumValue;
    GGWAVE_SAMPLE_FORMAT_I8: GgwaveEnumValue;
    GGWAVE_SAMPLE_FORMAT_U16: GgwaveEnumValue;
    GGWAVE_SAMPLE_FORMAT_I16: GgwaveEnumValue;
    GGWAVE_SAMPLE_FORMAT_F32: GgwaveEnumValue;
  };
  ProtocolId: {
    GGWAVE_PROTOCOL_AUDIBLE_NORMAL: GgwaveEnumValue;
    GGWAVE_PROTOCOL_AUDIBLE_FAST: GgwaveEnumValue;
    GGWAVE_PROTOCOL_AUDIBLE_FASTEST: GgwaveEnumValue;
    GGWAVE_PROTOCOL_ULTRASOUND_NORMAL: GgwaveEnumValue;
    GGWAVE_PROTOCOL_ULTRASOUND_FAST: GgwaveEnumValue;
    GGWAVE_PROTOCOL_ULTRASOUND_FASTEST: GgwaveEnumValue;
    GGWAVE_PROTOCOL_DT_NORMAL: GgwaveEnumValue;
    GGWAVE_PROTOCOL_DT_FAST: GgwaveEnumValue;
    GGWAVE_PROTOCOL_DT_FASTEST: GgwaveEnumValue;
  };
  GGWAVE_OPERATING_MODE_RX: number;
  GGWAVE_OPERATING_MODE_TX: number;
  GGWAVE_OPERATING_MODE_RX_AND_TX: number;
  getDefaultParameters: () => GgwaveParameters;
  init: (params: GgwaveParameters) => number;
  free: (instance: number) => void;
  encode: (
    instance: number,
    data: string,
    protocolId: GgwaveEnumValue,
    volume: number,
  ) => Int8Array;
  decode: (instance: number, data: Int8Array) => Int8Array;
  disableLog: () => void;
  enableLog: () => void;
  rxToggleProtocol: (protocolId: GgwaveEnumValue, state: number) => void;
  txToggleProtocol: (protocolId: GgwaveEnumValue, state: number) => void;
}

interface Window {
  ggwave_factory?: () => Promise<GgwaveModule>;
}
